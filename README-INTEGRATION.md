# MySuite Native Bridge — integrasi di source utama

`MySuiteNativeBridge` sekarang sudah diinisialisasi dan didaftarkan langsung oleh `MainActivity` pada halaman lokal MySuite dan plugin. Bridge lama `MySuite` tetap dipertahankan untuk kompatibilitas.

## Keamanan WebView
- Kedua bridge hanya tersedia pada halaman lokal yang dipercaya.
- Navigasi HTTP/HTTPS dari plugin dibuka melalui bar eksternal; kedua bridge dilepas sebelum halaman eksternal dimuat.
- Request jaringan dari halaman lokal diblokir, sehingga iframe atau resource eksternal tidak menerima akses ke bridge.
- Kembali ke MySuite/plugin lokal mendaftarkan ulang bridge.

## Integrasi aktivitas
- `MySuiteNativeBridge` diinisialisasi setelah WebView dibuat.
- `onActivityResult` mendelegasikan request code bridge sebelum memproses picker lama (41, 42, 43).
- `onDestroy` memanggil `release()`.
- `WebChromeClient.onShowFileChooser` memakai MIME type dan mode multi-select dari `FileChooserParams`; filter berbasis ekstensi menggunakan picker umum agar tidak salah filter.

## API file utama
- `saveFile(base64, fileName, mimeType, relativeFolder)` — simpan ke koleksi publik Android, termasuk Downloads.
- `readFile(uriOrPath)` — baca Base64 hingga 32 MB.
- `pickFile`, `pickFiles`, `pickFolder`, `pickImage`, `pickAudio`, `pickVideo`.
- `listFiles(treeUri, relativePath)`, `createFolder`, `createDocument`, `renameDocument`, `deleteDocument`, `getFileInfo`.
- `copyDocument(treeUri, sourcePath, targetPath, moveAfterCopy)` — salin/pindahkan file atau folder secara rekursif, maksimum 128 MB, 10.000 item, kedalaman 32.
- `shareFile`, `openFile`, `getStorageInfo`, dan API perangkat lainnya yang ada di `MySuiteNativeBridge.kt`.

## Batasan Android
Operasi File Manager memakai Storage Access Framework. Pengguna harus memilih folder dan memberi izin; aplikasi tidak boleh menganggap dirinya otomatis memiliki akses penuh ke `/storage/emulated/0`. Sebagian format Office/PDF dibuka melalui aplikasi Android yang tersedia.

Dependensi Code Scanner yang dipakai oleh bridge ditambahkan pada `app/build.gradle.kts`.

### Checklist SQLite bridge
Checklist uses `MySuiteNative.checklistLoad()`, `checklistSave(json)`, `checklistImport(callback)`, and `checklistExport()`. Its active database is stored under the app-private `files/checklist/checklist.sqlite` path and is independent of plugin installation/update paths.
