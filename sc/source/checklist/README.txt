Checklist - Plugin MySuite v1.0.0

Instalasi:
1. Buka MySuite.
2. Masuk ke pengelola plugin.
3. Impor Checklist-v1.0.0.zip.
4. Buka plugin Checklist.

Fungsi:
- Membuat dan menghapus kategori (beserta tugas di dalam kategori).
- Menambahkan tugas ke kategori.
- Menandai tugas selesai/belum selesai.
- Mengedit dan menghapus tugas.
- Nomor tugas ditampilkan berurutan per kategori.
- Tampilan tabel dan kategori asli dipertahankan.

Penyimpanan SQLite:
- Database aktif berada di penyimpanan privat MySuite: files/checklist/checklist.sqlite.
- Data tidak disimpan di folder instalasi plugin, sehingga pembaruan plugin tidak menghapus database.
- Impor menerima file .sqlite, .sqlite3, atau .db dengan tabel categories dan items sesuai format Checklist.
- Database diperiksa integritas, kolom, relasi kategori-tugas, dan batas datanya sebelum menjadi database aktif.
- Jika validasi impor gagal, database lama tetap dipakai.
- Ekspor menyalin database SQLite aktif ke folder Downloads dengan nama checklist.sqlite.
- Data JSON dari versi Checklist sebelumnya dimigrasikan otomatis jika database SQLite internal belum ada.

Catatan:
- Impor/ekspor SQLite membutuhkan MySuite dengan native bridge Checklist yang sudah diperbarui.
- tools/sqlite-viewer.html tetap disertakan sebagai utilitas viewer dari arsip asal.
- Plugin tidak memerlukan server Express, Node.js, npm, atau CDN.
