# MySuite patch notes

## Main app
- Registered `MySuiteNative` on trusted local app/plugin pages while preserving the legacy `MySuite` bridge.
- Removed both JavaScript bridges when opening external web pages; direct HTTP/HTTPS navigation and network subresources from local pages are routed/blocked so external frames cannot inherit the bridge.
- Delegated native picker activity results to `MySuiteNativeBridge` and release its resources in `onDestroy`.
- File chooser now respects MIME filters and multi-select mode; extension-based filters fall back to a broad document picker rather than forcing `audio/*`.
- Added the Google Play Services Code Scanner dependency required by `MySuiteNativeBridge`.
- Added bounded SAF recursive copy/move for files and folders (up to 128 MB total, 10,000 entries, depth 32).

## QR Studio
- Export now rasterizes the QR SVG into a crisp PNG and saves it in Downloads through `MySuiteNative` when available.

## Diagram Studio
- Export now renders a high-resolution PNG and saves it in Downloads through `MySuiteNative` when available.
- Existing delete-current-diagram and delete-selected-shape/connector actions are preserved.

## Finance Manager
- Export now uses the correct `.xml` extension and XML MIME type for the existing Excel 2003 SpreadsheetML format. The previous `.xls` extension incorrectly labelled XML as a binary XLS file.
- Import accepts XML files and gives a clear error for binary XLS/XLSX files, which are not supported by the current offline parser.
- Imported transaction IDs are rebuilt sequentially and uniquely, avoiding collisions when the source contains duplicate IDs.

## File Manager plugin
- Added `sc/source/file-manager` and `sc/File-Manager-v1.0.0.zip`.
- Uses Android Storage Access Framework: the user selects and grants a root folder; it does not silently assume unrestricted access to `/storage/emulated/0`.
- Includes dashboard, storage summary, categories, search, recent view, light/dark theme, folder navigation, create folder/file, recursive file/folder copy/cut/paste, multi-select delete, rename, info, and read-only viewers.
- Images/video/audio/text are previewed in-app where supported. PDF and Office formats are handed to Android's installed viewer app. Text reading is limited by the native bridge's 32 MB read limit.

## Validation performed
- `node --check` passed for changed JavaScript files.
- HTML parsing passed for changed plugin pages.
- Finance local API test passed for duplicate imported IDs and reindexing after deletion.
- Plugin ZIP archives passed `unzip -t`.
- Checklist JavaScript passed `node --check` and a mocked native-bridge smoke test for initial save, import callback, and export call.
- Bundled `migration/checklist.sqlite` passed SQLite `PRAGMA integrity_check` and contains the expected `categories` and `items` tables.

## Not verified
- Android Gradle build/device runtime tests were not run in this environment because Gradle/Android SDK are not installed. Install and test the updated APK on-device before relying on native bridge and SAF behavior.
- Binary `.xls`/`.xlsx` import/export is not implemented; Finance currently uses Excel 2003 XML (`finance.xml`).

## Checklist SQLite
- Added a private app-owned database at `files/checklist/checklist.sqlite`; the plugin installation folder is not used as the live data location.
- Checklist reads and writes its categories and tasks through native SQLite transactions. Existing JSON-backed Checklist data is migrated on first launch when no internal SQLite database exists.
- Import accepts `.sqlite`, `.sqlite3`, or `.db`, checks SQLite integrity and required table/column structure, validates row references and limits, and only swaps the active database after validation succeeds. Failed imports leave the previous database intact.
- Export copies the active SQLite database to Android Downloads as `checklist.sqlite`.
- Added import/export controls without changing the existing checklist table and category/task interactions.
