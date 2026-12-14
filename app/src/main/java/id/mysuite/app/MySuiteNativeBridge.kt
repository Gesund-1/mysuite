package id.mysuite.app

import android.app.*
import android.content.*
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.media.MediaPlayer
import android.net.Uri
import android.os.*
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.documentfile.provider.DocumentFile
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.util.concurrent.Executors
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

class MySuiteNativeBridge(
    private val activity: Activity,
    private val web: WebView
) {
    companion object {
        const val PICK_FILE = 8101
        const val PICK_FILES = 8102
        const val PICK_FOLDER = 8103
        const val CAPTURE_IMAGE = 8104
        const val PICK_MEDIA = 8105
        const val PICK_CHECKLIST_DB = 8110
        private const val MAX_CHECKLIST_DB_BYTES = 64L * 1024 * 1024
        private const val MAX_BYTES = 32 * 1024 * 1024
        private const val KEY_ALIAS = "mysuite.bridge.aes.v1"
    }

    private val worker = Executors.newFixedThreadPool(2)
    private var pendingCallback = "onFilePicked"
    private var pendingCameraUri: Uri? = null
    private var player: MediaPlayer? = null

    private fun result(ok: Boolean, data: Any? = null, error: String? = null) =
        JSONObject().put("ok", ok).put("data", data).put("error", error).toString()

    private fun js(callback: String, payload: String) {
        val safe = callback.filter { it.isLetterOrDigit() || it == '_' }
        if (safe.isBlank()) return
        activity.runOnUiThread {
            web.evaluateJavascript("if(typeof window.$safe==='function'){window.$safe(${JSONObject.quote(payload)});}else if(window.MySuiteNative&&typeof window.MySuiteNative.$safe==='function'){window.MySuiteNative.$safe(${JSONObject.quote(payload)});}", null)
        }
    }

    private fun fail(e: Exception) = result(false, error = e.message ?: "Operasi gagal")

    @JavascriptInterface fun bridgeVersion() = "2.0.0"

    // CHECKLIST: database SQLite aktif disimpan di area privat MySuite, bukan di folder plugin.
    private fun checklistDatabaseFile(): File = File(activity.filesDir, "checklist/checklist.sqlite").apply {
        parentFile?.mkdirs()
    }

    private fun openChecklistDatabase(file: File): SQLiteDatabase {
        file.parentFile?.mkdirs()
        val db = SQLiteDatabase.openOrCreateDatabase(file, null)
        db.execSQL("PRAGMA foreign_keys=ON")
        db.execSQL("CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL)")
        db.execSQL("CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL, content TEXT NOT NULL, checked INTEGER NOT NULL DEFAULT 0, FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE CASCADE)")
        return db
    }

    private fun checklistStateFromDatabase(file: File): JSONObject {
        val db = SQLiteDatabase.openDatabase(file.absolutePath, null, SQLiteDatabase.OPEN_READONLY)
        try {
            val integrity = db.rawQuery("PRAGMA integrity_check", null).use { c -> if (c.moveToFirst()) c.getString(0) else "" }
            require(integrity.equals("ok", ignoreCase = true)) { "Database SQLite rusak" }
            val tables = mutableSetOf<String>()
            db.rawQuery("SELECT name FROM sqlite_master WHERE type='table'", null).use { c -> while (c.moveToNext()) tables.add(c.getString(0)) }
            require("categories" in tables && "items" in tables) { "Format checklist.sqlite tidak dikenali" }
            fun columns(table: String): Set<String> {
                val out = mutableSetOf<String>()
                db.rawQuery("PRAGMA table_info($table)", null).use { c -> while (c.moveToNext()) out.add(c.getString(1)) }
                return out
            }
            require(columns("categories").containsAll(setOf("id", "name"))) { "Kolom categories tidak lengkap" }
            require(columns("items").containsAll(setOf("id", "category_id", "content", "checked"))) { "Kolom items tidak lengkap" }
            val categories = JSONArray()
            val categoryIds = mutableSetOf<Long>()
            db.rawQuery("SELECT id,name FROM categories ORDER BY id", null).use { c ->
                require(c.count <= 10000) { "Terlalu banyak kategori" }
                while (c.moveToNext()) {
                    val id = c.getLong(0); val name = c.getString(1)?.trim().orEmpty()
                    require(id > 0 && name.isNotEmpty() && name.length <= 500 && categoryIds.add(id)) { "Data kategori tidak valid" }
                    categories.put(JSONObject().put("id", id).put("name", name))
                }
            }
            val items = JSONArray()
            val itemIds = mutableSetOf<Long>()
            db.rawQuery("SELECT id,category_id,content,checked FROM items ORDER BY id", null).use { c ->
                require(c.count <= 50000) { "Terlalu banyak tugas" }
                while (c.moveToNext()) {
                    val id = c.getLong(0); val categoryId = c.getLong(1); val content = c.getString(2)?.trim().orEmpty()
                    require(id > 0 && itemIds.add(id) && categoryId in categoryIds && content.isNotEmpty() && content.length <= 5000) { "Data tugas tidak valid" }
                    items.put(JSONObject().put("id", id).put("category_id", categoryId).put("content", content).put("checked", if (c.getInt(3) == 0) 0 else 1))
                }
            }
            return JSONObject().put("schema", 1).put("categories", categories).put("items", items)
                .put("nextCategoryId", (categoryIds.maxOrNull() ?: 0L) + 1L)
                .put("nextItemId", (itemIds.maxOrNull() ?: 0L) + 1L)
        } finally { db.close() }
    }

    @JavascriptInterface fun checklistLoad(): String = try {
        val file = checklistDatabaseFile()
        if (!file.isFile) JSONObject().put("ok", true).put("data", JSONObject.NULL).toString()
        else result(true, checklistStateFromDatabase(file))
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun checklistSave(stateJson: String): String = try {
        require(stateJson.length <= 8 * 1024 * 1024) { "Data checklist terlalu besar" }
        val state = JSONObject(stateJson)
        val categories = state.optJSONArray("categories") ?: JSONArray()
        val items = state.optJSONArray("items") ?: JSONArray()
        require(categories.length() <= 10000 && items.length() <= 50000) { "Jumlah data checklist melebihi batas" }
        val ids = mutableSetOf<Long>()
        val categoryRows = ArrayList<Pair<Long, String>>()
        for (i in 0 until categories.length()) {
            val row = categories.getJSONObject(i); val id = row.getLong("id"); val name = row.getString("name").trim()
            require(id > 0 && ids.add(id) && name.isNotEmpty() && name.length <= 500) { "Data kategori tidak valid" }
            categoryRows.add(id to name)
        }
        val itemIds = mutableSetOf<Long>()
        val itemRows = ArrayList<Triple<Long, Long, Pair<String, Int>>>()
        for (i in 0 until items.length()) {
            val row = items.getJSONObject(i); val id = row.getLong("id"); val categoryId = row.getLong("category_id")
            val content = row.getString("content").trim(); val checked = if (row.optInt("checked") == 0) 0 else 1
            require(id > 0 && itemIds.add(id) && categoryId in ids && content.isNotEmpty() && content.length <= 5000) { "Data tugas tidak valid" }
            itemRows.add(Triple(id, categoryId, content to checked))
        }
        val db = openChecklistDatabase(checklistDatabaseFile())
        try {
            db.beginTransaction()
            try {
                db.delete("items", null, null); db.delete("categories", null, null)
                val catValues = ContentValues()
                categoryRows.forEach { (id, name) -> catValues.clear(); catValues.put("id", id); catValues.put("name", name); db.insertOrThrow("categories", null, catValues) }
                val itemValues = ContentValues()
                itemRows.forEach { (id, categoryId, detail) -> itemValues.clear(); itemValues.put("id", id); itemValues.put("category_id", categoryId); itemValues.put("content", detail.first); itemValues.put("checked", detail.second); db.insertOrThrow("items", null, itemValues) }
                db.setTransactionSuccessful()
            } finally { db.endTransaction() }
        } finally { db.close() }
        result(true, JSONObject().put("saved", true))
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun checklistImport(callback: String) {
        pendingCallback = callback
        activity.runOnUiThread {
            try {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "*/*"
                    putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/octet-stream", "application/vnd.sqlite3", "application/x-sqlite3", "application/x-sqlite"))
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                }
                activity.startActivityForResult(intent, PICK_CHECKLIST_DB)
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    @JavascriptInterface fun checklistExport(): String = try {
        val source = checklistDatabaseFile()
        require(source.isFile) { "Database Checklist belum tersedia" }
        // Pastikan file dapat dibuka dan valid sebelum diekspor.
        checklistStateFromDatabase(source)
        val name = "checklist.sqlite"
        if (Build.VERSION.SDK_INT >= 29) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, "application/vnd.sqlite3")
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = activity.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: error("Tidak dapat membuat file di Downloads")
            try {
                activity.contentResolver.openOutputStream(uri)?.use { out -> source.inputStream().use { it.copyTo(out) } } ?: error("Tidak dapat menulis file ekspor")
                values.clear(); values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                activity.contentResolver.update(uri, values, null, null)
            } catch (e: Exception) { activity.contentResolver.delete(uri, null, null); throw e }
            result(true, JSONObject().put("name", name).put("uri", uri.toString()))
        } else {
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            if (!dir.exists()) dir.mkdirs()
            val target = File(dir, name)
            source.inputStream().use { input -> target.outputStream().use { output -> input.copyTo(output) } }
            result(true, JSONObject().put("name", name).put("path", target.absolutePath))
        }
    } catch (e: Exception) { fail(e) }

    // FILE SYSTEM / IMPORT / EXPORT
    @JavascriptInterface fun saveFile(base64: String, fileName: String, mime: String, folder: String): String {
        return try {
            val name = fileName.substringAfterLast('/').substringAfterLast('\\').take(120)
            require(name.isNotBlank() && name != "." && name != "..")
            val bytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT)
            require(bytes.isNotEmpty() && bytes.size <= MAX_BYTES) { "File kosong atau melebihi 32 MB" }
            if (Build.VERSION.SDK_INT >= 29) {
                val relative = when (folder.lowercase()) {
                    "pictures", "picture" -> Environment.DIRECTORY_PICTURES
                    "movies", "movie" -> Environment.DIRECTORY_MOVIES
                    "music" -> Environment.DIRECTORY_MUSIC
                    else -> Environment.DIRECTORY_DOWNLOADS
                }
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                    put(MediaStore.MediaColumns.MIME_TYPE, mime.ifBlank { "application/octet-stream" })
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relative)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val collection = when (relative) {
                    Environment.DIRECTORY_PICTURES -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                    Environment.DIRECTORY_MOVIES -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                    Environment.DIRECTORY_MUSIC -> MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                    else -> MediaStore.Downloads.EXTERNAL_CONTENT_URI
                }
                val uri = activity.contentResolver.insert(collection, values) ?: error("Tidak dapat membuat file")
                try {
                    activity.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("Tidak dapat menulis file")
                    values.clear(); values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    activity.contentResolver.update(uri, values, null, null)
                    result(true, JSONObject().put("name", name).put("uri", uri.toString()))
                } catch (e: Exception) { activity.contentResolver.delete(uri, null, null); throw e }
            } else {
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!dir.exists()) dir.mkdirs()
                val file = File(dir, name)
                file.writeBytes(bytes)
                result(true, JSONObject().put("name", name).put("path", file.absolutePath))
            }
        } catch (e: Exception) { fail(e) }
    }

    @JavascriptInterface fun readFile(uriOrPath: String): String = try {
        val uri = if (uriOrPath.startsWith("content:") || uriOrPath.startsWith("file:")) Uri.parse(uriOrPath)
                  else Uri.fromFile(File(uriOrPath))
        val bytes = activity.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: error("File tidak dapat dibaca")
        require(bytes.size <= MAX_BYTES) { "File melebihi batas 32 MB" }
        result(true, JSONObject().put("base64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP))
            .put("size", bytes.size).put("uri", uri.toString()))
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun pickFile(mime: String, callback: String) = pick(mime, false, callback, PICK_FILE)
    @JavascriptInterface fun pickFiles(mime: String, callback: String) = pick(mime, true, callback, PICK_FILES)
    @JavascriptInterface fun pickImage(callback: String) = pick("image/*", false, callback, PICK_FILE)
    @JavascriptInterface fun pickAudio(callback: String) = pick("audio/*", false, callback, PICK_FILE)
    @JavascriptInterface fun pickVideo(callback: String) = pick("video/*", false, callback, PICK_FILE)

    private fun pick(mime: String, multiple: Boolean, callback: String, request: Int) {
        pendingCallback = callback
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE); type = mime.ifBlank { "*/*" }
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            }
            activity.startActivityForResult(intent, request)
        }
    }

    @JavascriptInterface fun pickFolder(callback: String) {
        pendingCallback = callback
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            }
            activity.startActivityForResult(intent, PICK_FOLDER)
        }
    }

    fun handleActivityResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        if (requestCode !in setOf(PICK_FILE, PICK_FILES, PICK_FOLDER, CAPTURE_IMAGE, PICK_MEDIA, PICK_CHECKLIST_DB)) return false
        if (resultCode != Activity.RESULT_OK || data == null && requestCode != CAPTURE_IMAGE) {
            js(pendingCallback, result(false, error = "Dibatalkan")); return true
        }
        try {
            when (requestCode) {
                PICK_CHECKLIST_DB -> {
                    val uri = data?.data ?: error("File database tidak dipilih")
                    val name = describeUri(uri).optString("name").lowercase()
                    require(name.endsWith(".sqlite") || name.endsWith(".db") || name.endsWith(".sqlite3")) { "Pilih file .sqlite yang valid" }
                    val dir = File(activity.filesDir, "checklist").apply { mkdirs() }
                    val temp = File(dir, "checklist.import-${System.currentTimeMillis()}.tmp")
                    val active = File(dir, "checklist.sqlite")
                    val backup = File(dir, "checklist.previous.tmp")
                    try {
                        activity.contentResolver.openInputStream(uri)?.use { input ->
                            temp.outputStream().use { output ->
                                val buffer = ByteArray(8192); var total = 0L
                                while (true) {
                                    val count = input.read(buffer); if (count < 0) break
                                    total += count; require(total <= MAX_CHECKLIST_DB_BYTES) { "Database melebihi batas 64 MB" }
                                    output.write(buffer, 0, count)
                                }
                            }
                        } ?: error("File database tidak dapat dibaca")
                        val importedState = checklistStateFromDatabase(temp)
                        if (backup.exists()) backup.delete()
                        if (active.exists()) require(active.renameTo(backup)) { "Tidak dapat mengamankan database lama" }
                        if (!temp.renameTo(active)) {
                            if (backup.exists()) backup.renameTo(active)
                            error("Gagal mengaktifkan database baru")
                        }
                        backup.delete()
                        js(pendingCallback, result(true, importedState))
                    } catch (e: Exception) {
                        temp.delete()
                        if (!active.exists() && backup.exists()) backup.renameTo(active)
                        throw e
                    }
                }
                PICK_FOLDER -> {
                    val uri = data?.data ?: error("Folder tidak dipilih")
                    val flags = data.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    activity.contentResolver.takePersistableUriPermission(uri, flags)
                    js(pendingCallback, result(true, JSONObject().put("uri", uri.toString()).put("name", DocumentFile.fromTreeUri(activity, uri)?.name)))
                }
                PICK_FILE -> {
                    val uri = data?.data ?: error("File tidak dipilih")
                    val flags = data.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION
                    try { activity.contentResolver.takePersistableUriPermission(uri, flags) } catch (_: Exception) {}
                    js(pendingCallback, result(true, describeUri(uri)))
                }
                PICK_FILES -> {
                    val arr = JSONArray()
                    data?.clipData?.let { clip -> for (i in 0 until clip.itemCount) arr.put(describeUri(clip.getItemAt(i).uri)) }
                    if (arr.length() == 0) data?.data?.let { arr.put(describeUri(it)) }
                    js(pendingCallback, result(true, arr))
                }
                CAPTURE_IMAGE -> js(pendingCallback, result(true, JSONObject().put("uri", (pendingCameraUri ?: data?.data).toString())))
            }
        } catch (e: Exception) { js(pendingCallback, fail(e)) }
        return true
    }

    private fun describeUri(uri: Uri): JSONObject {
        var name = uri.lastPathSegment ?: "file"
        var size = -1L
        activity.contentResolver.query(uri, null, null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME); if (ni >= 0) name = c.getString(ni) ?: name
                val si = c.getColumnIndex(OpenableColumns.SIZE); if (si >= 0) size = c.getLong(si)
            }
        }
        return JSONObject().put("uri", uri.toString()).put("name", name).put("size", size)
    }

    @JavascriptInterface fun listFiles(treeUri: String, relative: String): String = try {
        val root = DocumentFile.fromTreeUri(activity, Uri.parse(treeUri)) ?: error("Folder tidak valid")
        var dir = root
        relative.split('/').filter { it.isNotBlank() }.forEach { part ->
            dir = dir.findFile(part) ?: error("Folder tidak ditemukan: $part")
        }
        val arr = JSONArray()
        dir.listFiles().forEach { f ->
            arr.put(JSONObject().put("name", f.name).put("uri", f.uri.toString())
                .put("directory", f.isDirectory).put("file", f.isFile).put("size", f.length()).put("modified", f.lastModified()))
        }
        result(true, arr)
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun copyDocument(treeUri: String, sourcePath: String, targetPath: String, moveAfterCopy: Boolean): String = try {
        val root = DocumentFile.fromTreeUri(activity, Uri.parse(treeUri)) ?: error("Folder penyimpanan tidak valid")
        fun resolve(path: String): DocumentFile {
            var current = root
            path.split('/').filter { it.isNotBlank() }.forEach { part ->
                current = current.findFile(part) ?: error("Item tidak ditemukan: $part")
            }
            return current
        }
        require(sourcePath.isNotBlank()) { "Item sumber tidak valid" }
        val source = resolve(sourcePath)
        require(source.exists() && source.canRead()) { "Item sumber tidak dapat dibaca" }
        require(!source.isDirectory || (targetPath != sourcePath && !targetPath.startsWith(sourcePath.trimEnd('/') + "/"))) {
            "Folder tidak dapat disalin ke dalam dirinya sendiri"
        }
        val target = resolve(targetPath)
        require(target.isDirectory && target.canWrite()) { "Folder tujuan tidak dapat ditulis" }
        var totalBytes = 0L
        var entryCount = 0
        fun copyNode(item: DocumentFile, parent: DocumentFile, depth: Int): DocumentFile {
            require(depth <= 32) { "Struktur folder terlalu dalam" }
            entryCount++
            require(entryCount <= 10000) { "Terlalu banyak item untuk disalin" }
            val name = item.name?.takeIf { it.isNotBlank() && it != "." && it != ".." } ?: "item-$entryCount"
            if (item.isDirectory) {
                val dir = parent.createDirectory(name) ?: error("Gagal membuat folder: $name")
                try { item.listFiles().forEach { child -> copyNode(child, dir, depth + 1) } }
                catch (e: Exception) { dir.delete(); throw e }
                return dir
            }
            require(item.isFile) { "Jenis item tidak didukung: $name" }
            val mime = activity.contentResolver.getType(item.uri) ?: "application/octet-stream"
            val dest = parent.createFile(mime, name) ?: error("Gagal membuat file: $name")
            try {
                val input = activity.contentResolver.openInputStream(item.uri) ?: error("Tidak dapat membaca: $name")
                val output = activity.contentResolver.openOutputStream(dest.uri, "w") ?: error("Tidak dapat menulis: $name")
                input.use { ins -> output.use { out ->
                    val buffer = ByteArray(8192)
                    while (true) {
                        val count = ins.read(buffer); if (count < 0) break
                        totalBytes += count
                        require(totalBytes <= 128L * 1024 * 1024) { "Ukuran total salinan melebihi 128 MB" }
                        out.write(buffer, 0, count)
                    }
                } }
                return dest
            } catch (e: Exception) { dest.delete(); throw e }
        }
        val copied = copyNode(source, target, 0)
        if (moveAfterCopy && !source.delete()) {
            copied.delete()
            error("Salinan dibatalkan karena item asal gagal dihapus")
        }
        result(true, JSONObject().put("name", copied.name).put("uri", copied.uri.toString())
            .put("moved", moveAfterCopy).put("bytes", totalBytes).put("entries", entryCount))
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun createFolder(treeUri: String, parentPath: String, name: String): String =
        createSaf(treeUri, parentPath, name, true)
    @JavascriptInterface fun createDocument(treeUri: String, parentPath: String, name: String, mime: String): String =
        createSaf(treeUri, parentPath, name, false, mime)
    private fun createSaf(treeUri: String, parentPath: String, name: String, folder: Boolean, mime: String = "application/octet-stream"): String = try {
        require(name.isNotBlank() && !name.contains('/') && name != "." && name != "..")
        var dir = DocumentFile.fromTreeUri(activity, Uri.parse(treeUri)) ?: error("Folder tidak valid")
        parentPath.split('/').filter { it.isNotBlank() }.forEach { dir = dir.findFile(it) ?: error("Folder tidak ditemukan") }
        val f = if (folder) dir.createDirectory(name) else dir.createFile(mime, name)
        result(f != null, f?.let { JSONObject().put("uri", it.uri.toString()).put("name", it.name) }, if (f == null) "Gagal membuat item" else null)
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun renameDocument(uri: String, newName: String): String = try {
        require(newName.isNotBlank() && !newName.contains('/'))
        val f = DocumentFile.fromSingleUri(activity, Uri.parse(uri)) ?: error("Dokumen tidak valid")
        result(f.renameTo(newName), JSONObject().put("name", newName))
    } catch (e: Exception) { fail(e) }
    @JavascriptInterface fun deleteDocument(uri: String): String = try {
        val f = DocumentFile.fromSingleUri(activity, Uri.parse(uri)) ?: error("Dokumen tidak valid")
        result(f.delete())
    } catch (e: Exception) { fail(e) }
    @JavascriptInterface fun getFileInfo(uri: String): String = try {
        val f = DocumentFile.fromSingleUri(activity, Uri.parse(uri)) ?: error("File tidak valid")
        result(true, JSONObject().put("name", f.name).put("size", f.length()).put("modified", f.lastModified())
            .put("file", f.isFile).put("directory", f.isDirectory).put("canRead", f.canRead()).put("canWrite", f.canWrite()))
    } catch (e: Exception) { fail(e) }

    @JavascriptInterface fun shareFile(uri: String, mime: String) {
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_SEND).apply { type = mime.ifBlank { "*/*" }; putExtra(Intent.EXTRA_STREAM, Uri.parse(uri)); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            activity.startActivity(Intent.createChooser(intent, "Bagikan file"))
        }
    }
    @JavascriptInterface fun openFile(uri: String, mime: String) {
        activity.runOnUiThread {
            val intent = Intent(Intent.ACTION_VIEW).apply { setDataAndType(Uri.parse(uri), mime.ifBlank { "*/*" }); addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            activity.startActivity(Intent.createChooser(intent, "Buka dengan"))
        }
    }

    // CAMERA / BARCODE
    @JavascriptInterface fun capturePhoto(callback: String) {
        pendingCallback = callback
        activity.runOnUiThread {
            try {
                val values = ContentValues().apply { put(MediaStore.Images.Media.DISPLAY_NAME, "MySuite-${System.currentTimeMillis()}.jpg"); put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg") }
                pendingCameraUri = activity.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraUri)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                activity.startActivityForResult(intent, CAPTURE_IMAGE)
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    @JavascriptInterface fun scanBarcode(callback: String) {
        activity.runOnUiThread {
            try {
                GmsBarcodeScanning.getClient(activity).startScan()
                    .addOnSuccessListener { barcode -> js(callback, result(true, JSONObject()
                        .put("rawValue", barcode.rawValue).put("format", barcode.format).put("displayValue", barcode.displayValue))) }
                    .addOnCanceledListener { js(callback, result(false, error = "Scanner dibatalkan")) }
                    .addOnFailureListener { js(callback, result(false, error = it.message ?: "Scanner gagal")) }
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    // IMAGE PROCESSING
    @JavascriptInterface fun transformImage(uri: String, maxWidth: Int, maxHeight: Int, quality: Int, callback: String) {
        worker.execute {
            try {
                val bitmap = activity.contentResolver.openInputStream(Uri.parse(uri))?.use { BitmapFactory.decodeStream(it) } ?: error("Gambar tidak terbaca")
                val w = maxWidth.coerceIn(1, 4096); val h = maxHeight.coerceIn(1, 4096)
                val scale = minOf(1f, w.toFloat()/bitmap.width, h.toFloat()/bitmap.height)
                val outBmp = if (scale < 1f) Bitmap.createScaledBitmap(bitmap, (bitmap.width*scale).toInt(), (bitmap.height*scale).toInt(), true) else bitmap
                val out = ByteArrayOutputStream()
                outBmp.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(20,100), out)
                js(callback, result(true, JSONObject().put("base64", android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP))
                    .put("width", outBmp.width).put("height", outBmp.height).put("size", out.size())))
                if (outBmp !== bitmap) outBmp.recycle()
                bitmap.recycle()
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    // DEVICE / SYSTEM
    @JavascriptInterface fun getAppInfo(): String = result(true, JSONObject().put("package", activity.packageName)
        .put("version", activity.packageManager.getPackageInfo(activity.packageName, 0).versionName).put("sdk", Build.VERSION.SDK_INT))
    @JavascriptInterface fun getDeviceInfo(): String = result(true, JSONObject().put("manufacturer", Build.MANUFACTURER)
        .put("model", Build.MODEL).put("android", Build.VERSION.RELEASE).put("sdk", Build.VERSION.SDK_INT))
    @JavascriptInterface fun getBatteryInfo(): String {
        val bm = activity.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        return result(true, JSONObject().put("level", bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)))
    }
    @JavascriptInterface fun getNetworkInfo(): String {
        val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
        val n = cm.activeNetwork
        val caps = cm.getNetworkCapabilities(n)
        return result(true, JSONObject().put("connected", caps != null)
            .put("wifi", caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) == true)
            .put("cellular", caps?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR) == true))
    }
    @JavascriptInterface fun getStorageInfo(): String = result(true, JSONObject()
        .put("totalBytes", Environment.getDataDirectory().totalSpace).put("freeBytes", Environment.getDataDirectory().freeSpace))
    @JavascriptInterface fun setClipboard(text: String) {
        val cm = activity.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("MySuite", text))
    }
    @JavascriptInterface fun openAppSettings() { activity.startActivity(Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${activity.packageName}"))) }
    @JavascriptInterface fun openUrl(url: String) {
        val u = Uri.parse(url)
        require(u.scheme == "https" || u.scheme == "http")
        activity.startActivity(Intent(Intent.ACTION_VIEW, u))
    }
    @JavascriptInterface fun vibrate(milliseconds: Long) {
        val v = activity.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(milliseconds.coerceIn(1,1000), VibrationEffect.DEFAULT_AMPLITUDE))
        else @Suppress("DEPRECATION") v.vibrate(milliseconds.coerceIn(1,1000))
    }

    // NOTIFICATIONS / REMINDERS
    @JavascriptInterface fun scheduleNotification(id: Int, title: String, message: String, atMillis: Long): String = try {
        require(atMillis > System.currentTimeMillis())
        val intent = Intent(activity, MySuiteReminderReceiver::class.java).putExtra("title", title).putExtra("message", message)
        val pi = PendingIntent.getBroadcast(activity, id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val am = activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pi)
        else am.setExact(AlarmManager.RTC_WAKEUP, atMillis, pi)
        result(true, JSONObject().put("id", id).put("scheduledAt", atMillis))
    } catch (e: Exception) { fail(e) }
    @JavascriptInterface fun cancelNotification(id: Int): String = try {
        val intent = Intent(activity, MySuiteReminderReceiver::class.java)
        val pi = PendingIntent.getBroadcast(activity, id, intent, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
        if (pi != null) { (activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pi); pi.cancel() }
        result(true)
    } catch (e: Exception) { fail(e) }

    // AES-GCM ANDROID KEYSTORE
    private fun secretKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
        val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        kg.init(KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build())
        return kg.generateKey()
    }
    @JavascriptInterface fun encryptText(plain: String): String = try {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, secretKey())
        val encrypted = c.doFinal(plain.toByteArray(Charsets.UTF_8))
        result(true, JSONObject().put("iv", android.util.Base64.encodeToString(c.iv, android.util.Base64.NO_WRAP))
            .put("ciphertext", android.util.Base64.encodeToString(encrypted, android.util.Base64.NO_WRAP)).put("algorithm", "AES/GCM/NoPadding"))
    } catch (e: Exception) { fail(e) }
    @JavascriptInterface fun decryptText(ivBase64: String, cipherBase64: String): String = try {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, android.util.Base64.decode(ivBase64, android.util.Base64.DEFAULT)))
        result(true, c.doFinal(android.util.Base64.decode(cipherBase64, android.util.Base64.DEFAULT)).toString(Charsets.UTF_8))
    } catch (e: Exception) { fail(e) }

    // NETWORK
    @JavascriptInterface fun httpRequest(url: String, method: String, body: String, callback: String) {
        worker.execute {
            var conn: HttpURLConnection? = null
            try {
                val u = URL(url); require(u.protocol == "https" || u.protocol == "http")
                conn = u.openConnection() as HttpURLConnection
                conn.connectTimeout = 12000; conn.readTimeout = 20000; conn.requestMethod = method.uppercase().takeIf { it in setOf("GET","POST","PUT","DELETE","PATCH") } ?: "GET"
                if (body.isNotEmpty() && conn.requestMethod in setOf("POST","PUT","PATCH")) {
                    conn.doOutput = true; conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    conn.outputStream.use { it.write(body.toByteArray()) }
                }
                val code = conn.responseCode
                val stream = if (code in 200..399) conn.inputStream else conn.errorStream
                val text = stream?.bufferedReader()?.use { it.readText().take(2_000_000) }.orEmpty()
                js(callback, result(code in 200..299, JSONObject().put("status", code).put("body", text)))
            } catch (e: Exception) { js(callback, fail(e)) } finally { conn?.disconnect() }
        }
    }

    @JavascriptInterface fun downloadFile(url: String, fileName: String, callback: String) {
        worker.execute {
            try {
                val u = URL(url); require(u.protocol == "https" || u.protocol == "http")
                val conn = u.openConnection() as HttpURLConnection
                conn.connectTimeout = 15000; conn.readTimeout = 30000
                conn.inputStream.use { input ->
                    val bytes = input.readBytes(); require(bytes.size <= MAX_BYTES) { "Download melebihi 32 MB" }
                    val b64 = android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
                    val saved = saveFile(b64, fileName, conn.contentType ?: "application/octet-stream", "Download")
                    js(callback, saved)
                }; conn.disconnect()
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    // ZIP / UNZIP - extraction is confined to selected SAF tree
    @JavascriptInterface fun zipFiles(treeUri: String, relativeFolder: String, fileNamesJson: String, callback: String) {
        worker.execute {
            try {
                val root = DocumentFile.fromTreeUri(activity, Uri.parse(treeUri)) ?: error("Folder tidak valid")
                var dir = root
                relativeFolder.split('/').filter { it.isNotBlank() }.forEach { dir = dir.findFile(it) ?: error("Folder tidak ditemukan") }
                val names = JSONArray(fileNamesJson)
                val out = ByteArrayOutputStream()
                ZipOutputStream(out).use { zip ->
                    for (i in 0 until names.length()) {
                        val name = names.getString(i); val f = dir.findFile(name) ?: continue
                        if (f.isFile) {
                            zip.putNextEntry(ZipEntry(name))
                            activity.contentResolver.openInputStream(f.uri)?.use { it.copyTo(zip) }
                            zip.closeEntry()
                        }
                    }
                }
                require(out.size() <= MAX_BYTES)
                js(callback, result(true, JSONObject().put("base64", android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP))))
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    @JavascriptInterface fun unzipBase64(treeUri: String, relativeFolder: String, zipBase64: String, callback: String) {
        worker.execute {
            try {
                val root = DocumentFile.fromTreeUri(activity, Uri.parse(treeUri)) ?: error("Folder tidak valid")
                var dir = root
                relativeFolder.split('/').filter { it.isNotBlank() }.forEach { dir = dir.findFile(it) ?: error("Folder tidak ditemukan") }
                val raw = android.util.Base64.decode(zipBase64, android.util.Base64.DEFAULT)
                require(raw.size <= MAX_BYTES)
                var count = 0
                ZipInputStream(ByteArrayInputStream(raw)).use { zin ->
                    while (true) {
                        val entry = zin.nextEntry ?: break
                        val name = entry.name.replace('\\','/')
                        require(!name.startsWith("/") && name.split('/').none { it == ".." }) { "Path ZIP tidak aman" }
                        if (entry.isDirectory) {
                            var target = dir
                            name.trimEnd('/').split('/').filter { it.isNotBlank() }.forEach { target = target.findFile(it) ?: target.createDirectory(it) ?: error("Gagal membuat folder") }
                        } else {
                            val parts = name.split('/'); var target = dir
                            parts.dropLast(1).filter { it.isNotBlank() }.forEach { target = target.findFile(it) ?: target.createDirectory(it) ?: error("Gagal membuat folder") }
                            val doc = target.createFile("application/octet-stream", parts.last()) ?: error("Gagal membuat file")
                            activity.contentResolver.openOutputStream(doc.uri)?.use { output ->
                                val buf = ByteArray(8192); var total = 0
                                while (true) { val n = zin.read(buf); if (n < 0) break; total += n; require(total <= MAX_BYTES); output.write(buf,0,n) }
                            }
                            count++
                        }
                        zin.closeEntry()
                    }
                }
                js(callback, result(true, JSONObject().put("extracted", count)))
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }

    // MEDIA PLAYER
    @JavascriptInterface fun mediaPlay(uri: String, callback: String) {
        activity.runOnUiThread {
            try {
                player?.release()
                player = MediaPlayer().apply {
                    setDataSource(activity, Uri.parse(uri))
                    setOnPreparedListener { it.start(); js(callback, result(true, JSONObject().put("duration", it.duration))) }
                    setOnCompletionListener { js(callback, result(true, "completed")) }
                    setOnErrorListener { _, what, extra -> js(callback, result(false, error = "MediaPlayer error $what/$extra")); true }
                    prepareAsync()
                }
            } catch (e: Exception) { js(callback, fail(e)) }
        }
    }
    @JavascriptInterface fun mediaPause() { player?.pause() }
    @JavascriptInterface fun mediaResume() { player?.start() }
    @JavascriptInterface fun mediaSeek(positionMs: Int) { player?.seekTo(positionMs.coerceAtLeast(0)) }
    @JavascriptInterface fun mediaStop() { player?.stop(); player?.release(); player = null }
    @JavascriptInterface fun mediaInfo(): String = result(true, JSONObject().put("playing", player?.isPlaying ?: false)
        .put("position", player?.currentPosition ?: 0).put("duration", player?.duration ?: 0))

    fun release() { try { player?.release() } catch (_: Exception) {}; player = null; worker.shutdown() }
}

class MySuiteReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = "mysuite_reminders"
        if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(channel, "MySuite Reminders", NotificationManager.IMPORTANCE_DEFAULT))
        val notification = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, channel) else @Suppress("DEPRECATION") Notification.Builder(context)
        notification.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(intent.getStringExtra("title") ?: "MySuite")
            .setContentText(intent.getStringExtra("message") ?: "Pengingat")
            .setAutoCancel(true)
        manager.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification.build())
    }
}
