# OCR strategy

Decisions and plan for text extraction and OCR. Built on `feat/ocr-text-extraction`, not merged. Last updated 2026-11-29.

## Problem

The state before this branch:

- OCR exists on the desktop (`db/ocr.rs`, `pdf-inspector` with PP-OCRv6) but needs PDFium and ONNX Runtime, and the app ships neither. Failures are silent.
- Measured on one real library: about 4 in 10 files have no indexed text, PDFs included. Of those PDFs, two thirds are scans and one third have a text layer (cause unknown).
- HEIC, GIF and WebP are not handled.
- Search text stays on the device that extracted it. Phone search reads titles and blocks only.

## Decided

- Extraction runs on the device. No cloud OCR.
- Every file type that holds text should become searchable.
- Desktop uses [Xberg](https://github.com/xberg-io/xberg), in the Rust layer.
- iOS uses Apple frameworks only (PDFKit and Vision) through our own local Expo module. No Xberg and no third party OCR package on the phone.
- Extracted text syncs between devices.
- "No text found" syncs too, so other devices don't try again and the phone notice goes away. The Mac still tries again after another platform.
- On iOS, DOCX, PPTX, XLSX, old DOC, PPT and XLS, and images inside Office files get their text only through sync from desktop.
- The phone shows a notice that a computer is needed to read such a file, probably on the file detail page.
- Notice with sync on: "Open Nookly on your computer to make this file searchable."
- Notice with sync off: "Turn on sync and open Nookly on your computer to make this file searchable."
- macOS and iOS are the focus. Windows and Linux only need to work.
- Of several results for a file, one whole result is used, from the best platform: macOS, then iOS, then Windows and Linux.
- The Mac extracts a file again when only an iPhone result exists.
- Extracted text is stored in S3.
- Extraction starts by itself and runs in the background. The user never has to trigger it, but can see it.
- Every file whose text is not read yet shows an icon with its state. The icon shows how severe the issue is.
- No progress indicator in the desktop titlebar.
- A file that could not be read has a "Try Again" button on its detail page.
- A batch action reindexes many files without search text at once.
- Windows and Linux use PaddleOCR on ONNX Runtime, linked into the app, with the models shipped. Pure Rust (tract) is the fallback if a build fails.
- The fallback applies: the ready made ONNX Runtime does not link on Ubuntu 22.04, where Linux releases are built. Windows and Linux run PaddleOCR with tract.

## Details

Proposed in planning and built as written.

### Desktop

- Xberg replaces `pdf-inspector`, `db/ocr.rs` and `db/office_text.rs`.
- OCR engine on macOS (Apple silicon and Intel): Apple Vision as a custom Xberg backend.
- Only the needed Xberg features (PDF, Office, OCR). Never `full`, which adds cloud AI and URL fetching.
- Extraction runs in a worker process: the same binary in a hidden mode, no database access, a time limit, one file at a time. Release builds use `panic = "abort"`, so a crash in the app process would close Nookly.

### iOS

- The module exposes `extract(path)`, returning text and status.
- PDFKit for text layers, Vision (`VNRecognizeTextRequest`) for scans and images, plain reads for text and code.
- Set the recognition languages, respect image orientation and keep enough resolution for small print.
- Page by page. Mark each attempt before it starts, so a broken file cannot cause a crash loop.
- The notice shows only while no result exists for the file's current contents.
- Audio, video and archives get no notice.
- Android gets no OCR for now.

### Background and visibility

- Extraction starts when a file is added or arrives, and for older files after the update. New files come first.
- One file at a time. It never blocks the app and carries on after a restart.
- File detail page (desktop, phone, tablet): "Waiting", "Reading text", "Searchable", "No text found", "Could not read this file", "Needs a password" or the computer notice.
- The state icon shows in the file list and grid and on the file detail page (desktop, phone, tablet), with a tooltip on desktop and an accessibility label on the phone. No overall file count anywhere.
- No toasts and no dialogs.
- A file that already has a result shows no icon, also while the Mac reads it again.
- The Reindex button on the Files page is the batch action. It queues every file without text, "No text found" included, and works in the background. It shows only while a file could not be read.
- Phone and tablet get the same action for the files they can read themselves. The CLI `reindex` action stays.
- Try Again and Reindex run even when the device already stored a result.
- On the iPhone, extraction runs while Nookly is open.

Colour and shape follow severity, on the scale toasts already use. Red stays unused, since no state here puts data at risk.

| State                                      | Severity                              | Icon (Tabler)                  | Colour           |
| ------------------------------------------ | ------------------------------------- | ------------------------------ | ---------------- |
| Waiting                                    | none, runs by itself                  | `IconClock`                    | grey             |
| Reading text                               | none, runs by itself                  | `IconLoader2`, spin            | grey             |
| Needs a computer, sync on (phone, tablet)  | low, ends once the computer is opened | `IconDeviceDesktop`            | grey             |
| Needs a computer, sync off (phone, tablet) | caution, stays until the user acts    | `IconDeviceDesktopExclamation` | caution (yellow) |
| Needs a password                           | caution, stays until the user acts    | `IconLock`                     | caution (yellow) |
| Could not read                             | warning, stays unsearchable           | `IconAlertTriangle`            | warning (orange) |
| Searchable or no text found                | none                                  | none                           |                  |
| Nothing to read (audio, video, other)      | none                                  | none                           |                  |

"Could not read" shows only once the app has given up retrying. Until then the file shows "Waiting".

### Coverage

| File type                  | Desktop                 | iOS            |
| -------------------------- | ----------------------- | -------------- |
| PDF with a text layer      | Xberg                   | PDFKit         |
| Scanned or mixed PDF       | Xberg and OCR           | PDFKit, Vision |
| Images, HEIC included      | OCR                     | Vision         |
| Text and code              | direct read             | direct read    |
| DOCX, PPTX, XLSX           | Xberg                   | synced only    |
| Images inside Office files | OCR, check in Phase 0   | synced only    |
| Old DOC, PPT, XLS          | Xberg, check in Phase 0 | synced only    |
| Audio, video, archives     | out of scope            | out of scope   |

### Storage and sync

- Text is not stored in database rows. Each result is one compressed file in S3, holding all pages. It travels through the existing file sync (hash checked, retried, a row points at it only once the server has it).
- A new synced table holds one small row per file and platform (macOS, iOS, Windows and Linux): hash of the contents it came from, "text" or "no text", engine version and hash of the text file.
- A row syncs as a whole (`Merge::Record`), so fields of two results never mix.
- Each platform writes only its own row, so devices of different platforms never overwrite each other and nothing needs merging.
- Every device picks the same result: made from the current contents, then text over "no text", then macOS before iOS before Windows and Linux, then the newer engine version.
- Two devices of one platform share a row and the newer edit wins. A device never replaces a row with a higher engine version.
- The Mac extracts when there is no Mac result for the current contents. Other devices extract only when there is no result at all.
- Failures with their reason, and "unsupported", stay on the device.
- The search index stays local on each device and is rebuilt from the downloaded text. Desktop uses `search_index`, the phone gets its own local table.
- Privacy: the bucket is encrypted at rest (SSE-ONE, Scaleway keys), and so is the database. In S3 a database leak alone does not expose file text. The server can still read it.

## Plan

### Phase 0: spike

Throwaway project outside the repo, on copies of real files only.

- [x] Run Xberg on the PDFs without text and count successes.
- [x] Compare a sample of already indexed files. None may get worse.
- [x] Compare Vision and PaddleOCR on German scans, HEIC and handwriting.
- [x] Check that Xberg with Vision beats PDFKit with Vision on scans. The platform order assumes it.
- [ ] Explain the unindexed PDFs with a text layer.
- [x] Measure time, memory, crashes and app size growth.
- [ ] Build for all four desktop targets, Intel Mac included.

Go on only if the results beat today's. Otherwise revisit Xberg.

### Phase 1: desktop extraction

- [x] Add Xberg at an exact version and raise the Rust toolchain.
- [x] Worker process.
- [x] OCR backends per platform.
- [x] Local status and engine version per file (migration).
- [x] Automatic backfill in the background, including partly indexed PDFs.
- [x] Expose status through the file schema for the CLI and update snapshots.
- [x] State icons, status on the file page, Try Again, Reindex as a background batch action.
- [x] Remove the old extractors.

### Phase 2: sync and phone search

- [x] Migration for the result table, `EXPECTED_HASHES`, sync registry, exported schema.
- [x] Add the text files to file sync (`BLOB_COLUMNS`) and index them once downloaded.
- [ ] Release the server first. An older server refuses unknown tables.
- [x] Pull everything once after the upgrade. Older clients skip unknown tables but still move their cursor.
- [x] Write existing `search_index` file text out as results. Idempotent, removes nothing.
- [x] Desktop search takes in synced text.
- [x] Phone search covers file text.

### Phase 3: iOS extraction

- [x] Expo module.
- [x] Extract files added on the phone.
- [x] Backfill files without text while the app is open.
- [x] State icons, status, Try Again and Reindex on phone and tablet.
- [x] Notice on the file detail page, on phone and tablet, for files that need a computer.

### Phase 4: files with a password

Decided: view and search, never save the password, PDF and Office.

- [x] Desktop opens locked PDF, DOCX, XLSX, PPTX, DOC and PPT and reads them with the password.
- [x] "Needs a password" state (yellow lock) and a password form in place of the file.
- [x] iPhone and iPad open and read locked PDF. Locked Office files get their text from the computer.
- Not covered: XLS, OpenDocument and iWork with a password, Office files encrypted with
  anything but the usual AES and SHA512, and unlocking from the command line.

Found while building it:

- Xberg 1.5.4 does not hand the PDF password to its page renderer, so a locked scanned PDF
  fails. We decrypt it in memory first.
- `office-crypto` does not check the password of newer Office files. A wrong one gives
  garbage, so the result is checked for a ZIP or compound file header.

## Phase 0 results

Measured on private read only copies of real files and on generated and public samples.

- Over 99% of PDFs without text gave text, after raising Xberg's size limits. The default limits caused most of the failures.
- Already indexed files: median word recall 0.986.
- Pictures: nearly 9 in 10 PNG files gave text. Most HEIC files hold none, the rest gave text.
- Scans: Xberg with Vision read about 8% more words than PDFKit with Vision. The platform order holds.
- Handwriting: printed style and ordinary handwriting read well. Barely readable and calligraphic writing partly. Old German Kurrent script does not read.
- Vision takes about 12 s on its first call, then 0.1 to 0.4 s.
- Release build on an M series Mac, 130 sample files through the worker: 74 s in all, median 0.04 s, slowest 26 s (a JPEG 2000 PDF). One crash (XLSB), contained. The worker peaked near 900 MB and ends when there is nothing left to read.
- Same run repeated with warm system caches: 22 s in all, median 0.06 s, slowest 2.7 s, about 0.25 s per scanned page, 494 pages of PDF text in 5 s. A fresh worker answers its first picture in 0.15 s.
- Release binary on Apple silicon: 61.6 MB against 41.4 MB for 1.1.1.
- Expected words found on the same generated samples: iPhone 28 of 29, Mac 27, Linux (PaddleOCR) 26. PaddleOCR reads German and ordinary handwriting well, runs words together in messy writing and cannot open HEIC.
- Linux, optimised build, one process per file: 0.6 to 4 s per picture, about 3.5 s per scanned page.

## Found while building

- Xberg switches on `preserve_order` in `serde_json` for the whole app, so JSON keys keep insertion order instead of sorting. Checked: block attributes and stored JSON are unaffected, only the key order of command line output and the settings file differs.
- Old OpenDocument, DOC, PPT and XLS read fine. XLSB crashes the reader, which the worker process contains.
- A text layer with symbols only counts as no text.
- Debug links warn that the `__eh_frame` section is too large.
- Built and tested: Apple silicon, the whole Rust suite on Ubuntu 22.04 (arm64). Built only: Intel Mac. Not checked: Windows (CI covers it on push), x86_64 Linux.
- The search speed test (`search_stays_within_its_budget_on_20000_entities`) fails on the Mac while the whole suite runs in parallel and passes alone.
- PaddleOCR models are Apache 2.0 and ship inside the Windows and Linux builds.
