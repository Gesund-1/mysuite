# Finance Manager

- Data transaksi dikelola melalui API lokal plugin.
- Ekspor/impor yang tersedia saat ini memakai **Excel 2003 SpreadsheetML XML** dengan nama `finance.xml`. File ini dapat dibuka oleh aplikasi spreadsheet yang mendukung format Excel XML.
- File XLS/XLSX biner (BIFF/OOXML) belum didukung oleh parser offline saat ini; jangan mengganti ekstensi XML menjadi `.xls`.
- Saat impor, transaksi divalidasi sebelum mengganti data; ID disusun ulang menjadi urut dan unik.
