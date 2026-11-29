# MySuite Master Native Bridge — patch ZIP

Paket ini menambahkan bridge native universal sebagai objek JavaScript terpisah `MySuiteNative`.
Bridge lama `MySuite` tidak dihapus atau diganti, sehingga plugin yang sudah ada tetap kompatibel.

## Isi
- `MySuiteNativeBridge.kt`: implementasi native untuk penyimpanan file universal, pembacaan file, picker file/folder/gambar/audio/video, operasi dasar SAF, info file, share/open, info perangkat/baterai/jaringan/penyimpanan, clipboard, dan membuka pengaturan/URL.
- File ini sengaja terpisah agar mudah ditinjau dan tidak merombak `MainActivity.kt`.

## Integrasi wajib di MainActivity.kt

1. Tambahkan properti di dalam `MainActivity`:

```kotlin
private lateinit var nativeBridge: MySuiteNativeBridge
```

2. Setelah `web = WebView(this)` dibuat, inisialisasi:

```kotlin
nativeBridge = MySuiteNativeBridge(this, web)
```

3. Di setiap tempat yang sudah memanggil:

```kotlin
web.addJavascriptInterface(Bridge(), "MySuite")
```

tambahkan tepat setelahnya:

```kotlin
web.addJavascriptInterface(nativeBridge, "MySuiteNative")
```

Ada pemanggilan di `onCreate`, `showHome`, `returnToPlugin`, dan `openPlugin`.

4. Di awal `onActivityResult`, setelah `super.onActivityResult(...)`, tambahkan:

```kotlin
if (::nativeBridge.isInitialized &&
    nativeBridge.handleActivityResult(requestCode, resultCode, data)
) return
```

Jangan menghapus penanganan request code lama (41, 42, 43).

## Contoh pemakaian JavaScript

```javascript
// Simpan SVG/PNG/XLS/PDF/JSON/CSV/ZIP dan format lain.
// MIME type menentukan tipe file; lokasi default Download.
const result = JSON.parse(
  MySuiteNative.saveFile(base64Data, "diagram.svg", "image/svg+xml", "Download")
);
if (result.ok) console.log(result.path);

// Memilih satu file (hasil dikirim asynchronous).
window.MySuiteNative = window.MySuiteNative || {};
window.MySuiteNative.onFilePicked = (result) => {
  if (!result.ok) return;
  const file = result.file; // {uri,name,mimeType,size}
};
MySuiteNative.pickFile("*/*", "onFilePicked");

// Memilih folder SAF.
window.MySuiteNative.onFolderPicked = (result) => {
  if (result.ok) console.log(result.uri, result.name);
};
MySuiteNative.pickFolder("onFolderPicked");

// Membaca file terpilih (base64, maksimal 32 MB).
const read = JSON.parse(MySuiteNative.readFile(file.uri));

// Operasi folder SAF menggunakan URI tree yang diperoleh dari pickFolder().
const listing = JSON.parse(MySuiteNative.listFiles(treeUri, ""));
```

## API yang tersedia

### File & penyimpanan
- `saveFile(base64, fileName, mimeType, relativeFolder)`
- `readFile(uriOrPath)`
- `pickFile(mimeType, callbackName)`
- `pickFiles(mimeType, callbackName)`
- `pickFolder(callbackName)`
- `pickImage(callbackName)`, `pickAudio(callbackName)`, `pickVideo(callbackName)`
- `listFiles(treeUri, relativePath)`
- `createFolder(treeUri, parentPath, name)`
- `createDocument(treeUri, parentPath, name, mimeType)`
- `renameDocument(documentUri, newName)`
- `deleteDocument(documentUri)`
- `getFileInfo(uri)`
- `shareFile(uri, mimeType)`
- `openFile(uri, mimeType)`

### Sistem
- `bridgeVersion()`
- `getAppInfo()`
- `getDeviceInfo()`
- `getBatteryInfo()`
- `getNetworkInfo()`
- `getStorageInfo()`
- `setClipboard(text)`
- `openAppSettings()`
- `openUrl(url)`

Picker mengirim hasil melalui callback JavaScript yang dipilih. Callback hanya menerima nama fungsi sederhana yang divalidasi.

## Batasan dan catatan penting

- Operasi SAF hanya dapat mengelola file/folder di dalam tree URI yang dipilih pengguna. Ini memang batasan Android, bukan bug.
- `saveFile` menerima Base64 hingga 32 MB. Untuk file lebih besar, implementasikan streaming khusus; jangan mengirim file besar melalui JavaScript interface.
- `readFile` membatasi hasil hingga 32 MB agar tidak menghabiskan memori WebView.
- `saveFile` menyimpan ke koleksi MediaStore yang sesuai untuk Download/Pictures/Movies/Music. Subfolder didukung melalui `relativeFolder`.
- Android 10+ tidak memerlukan izin all-files untuk menyimpan melalui MediaStore atau mengakses dokumen yang dipilih lewat SAF.
- Bridge tidak memberikan akses jaringan arbitrer, enkripsi password, pemutar media native, scanner kamera, OCR, konversi format, atau penjadwalan notifikasi. API semacam itu memerlukan desain izin, dependensi, dan pengujian khusus; tidak dibuat sebagai fungsi kosong.
- Jangan mengekspos bridge ini pada halaman web eksternal. Pertahankan penghapusan `MySuite` pada halaman eksternal dan jangan menambahkan `MySuiteNative` di sana.
- Sebelum rilis, build dan uji di perangkat Android 7–15, termasuk pembatalan picker, URI tanpa ukuran, folder read-only, nama duplikat, dan kegagalan tulis.

## Kompatibilitas
`MainActivity.kt` dan bridge lama tidak dihapus. `saveFinanceXls()`, `getData()`, `setData()`, `plugins()`, dan API plugin lama tetap dipakai oleh plugin yang sudah ada.
