# The file viewer

**Principle: nothing downloads unless the user presses a Download button.** Canvas file links in this app never
navigate. They open the viewer, and so do message attachments.

**Extension mode has no viewer.** Without a token a file cannot be looked up or downloaded (`getFile` and
`downloadFile` reject), so `openFile()` in `FileViewerContext` opens the address (http/https only) in Canvas in a new
tab, where the student is signed in, instead of showing the viewer. In the API-token edition there is always a token,
so the viewer is always used.

**How a file opens**

1. A link is clicked. `HtmlContent` rewrites Canvas file links to `href="#"` with the real URL in `data-canvas-file`
   (and strips any `download` attribute), then intercepts the click. Buttons elsewhere call `openFile()` directly.
2. `FileViewer` extracts the file id from the URL (`/files/<id>`), calls `GET /files/:id` (token auth) to get the
   file's real name, content type and a **pre-signed download URL**.
3. It downloads the bytes with `getBlob` and makes a local `blob:` URL. **Everything after this reads the local copy.**
4. The file's category is chosen from its extension/content type (`getFileTypeCategory`) and the matching viewer
   renders it. If lookup or download fails, an error panel explains why (CORS, denied, not found); if the signed link is
   known it offers an explicit **Download file** button.

**Viewers**

| Type | How | Notes |
|---|---|---|
| PDF | **PDF.js** (`pdfjs-dist`, the *legacy* build) draws each page to a `<canvas>` | Only pages within 1,200 px of the view are drawn; pages further away are released (each drawn page is ~13 MB at 100% on a 2x screen) and redrawn on return. Canvas capped at ~16 megapixels. If the background worker does not answer within 10 s it **falls back to main-thread parsing** (and remembers that for the session). 60 s overall limit. Verifies the bytes start with `%PDF-`. Every `getDocument` (here and in the connector's text extraction, `lib/extractText.ts`) gets `pdfjsAssets()` (`lib/pdfjsAssets.ts`): the addresses of PDF.js's WebAssembly image decoders, standard fonts, character maps and color profile, which `vite.config.ts` (`pdfjsAssets`) serves at `/pdfjs/` in dev and copies into a build (its PDF-scripting engine, quickjs, is left out). Without them a scanned PDF's JBIG2 images are dropped ("Jbig2Error: JBig2 failed to initialize"; seen Nov 6, 2026 on a student's scanned exam), as are JPEG 2000 images, and non-embedded fonts and CJK text fall back. |
| DOCX | `docx-preview` | Hyperlinks restricted to http/https/mailto. Fonts get stand-ins of the same kind (`withFontFallback`: a document names only "Aptos" or "Calibri", which a Mac usually lacks, and the browser would use its default serif); embedded fonts load from `blob:` (allowed in the CSP's `font-src`). Hyphenation off (`hyphens: manual`): docx-preview hyphenates every paragraph, Word does not. Charts, which docx-preview leaves out, go in as SVG pictures first (`lib/docxCharts.ts`). Bullets, drawn shapes, content controls in tables, sizes and spacing: `lib/docxPrepare.ts`; if that fails, the library draws the file without those fixes. |
| XLSX / XLSM / XLS / XLSB / CSV / TSV / ODS | SheetJS (`xlsx` 0.20.3) for the values (`cell.w`, the text as Excel shows it) + `lib/xlsxStyles/` for the formatting SheetJS's free edition does not read (fills with theme colors and tint, fonts, borders, alignment, column widths, row heights, hidden rows and columns, gridlines, from `xl/styles.xml`, the theme and each sheet's XML) → `SheetTable`, drawn as elements (never injected HTML) on a white page in light and dark mode, with column letters and row numbers | Sheet tabs; hidden sheets skipped; merged cells; **max 2,000 rows and 200 columns per sheet** (`MAX_SHEET_ROWS`, `MAX_SHEET_COLS`; a longer sheet says "Showing the first 2,000 of N rows"). 30 s limit (`OFFICE_TIMEOUT_MS`) to read the values, and again for the formatting. Formatting is .xlsx/.xlsm only; .xls, .xlsb, .ods, .csv and .tsv show their values, and so does a file whose formatting cannot be read (`[file viewer] spreadsheet formatting skipped` in the console). Conditional formatting (`lib/xlsxConditional.ts`) is applied over each cell's own style; data bars are a background gradient. Charts (`lib/officeChart/`), pictures and text boxes are placed from the header cells' measured positions (`th[data-col]`, `th[data-row]`), and the grid grows to hold them. Groups of shapes are not drawn. `src/test/Habilidades Digitales; MS Excel Table.xlsx` is a real student file with color scales and a combo chart (bars, dashed line, data table) to check against. Cell hyperlinks (http/https only) open in a new tab. |
| PPTX | `pptx-preview` | Slides stacked in one scroll area; texts drawn by `lib/pptxText.ts` in the boxes the library places, from a deck rewritten by `lib/pptxPrepare.ts`; EMF and TIFF pictures converted (`lib/officePictures.ts`); slide shape read from `ppt/presentation.xml`. Charts are drawn by `lib/officeChart/`, not the library's ECharts: after the deck renders, each slide's `.chart-node` boxes become pictures (`lib/pptxCharts.ts`). A chart whose box could not be matched keeps the library's drawing, where a chart with no title would show a Chinese placeholder; the viewer blanks it. If the deck cannot be rewritten, the library draws the original. |
| Images | `<img>` at natural size | 100% = fit to width, never upscaled. |
| Code | Monaco editor (read-only) | Language from extension (`getMonacoLanguage`). Zoom = font size; light or dark as the app is. Monaco loads its assets from a CDN. MATLAB `.m` files (and `.tex`, which Monaco cannot color either) show as plain text with line numbers. |
| Text (`.txt`, `.log`, or any `text/plain`) | `TextViewer` (`TextViewers.tsx`): the text in a wrapping monospace block, never as HTML | Zoom = font size. |
| Markdown (`.md`) | `MarkdownViewer`: `markdownHtml` (`lib/markdown.ts`, the `marked` library, GitHub's flavor) → `HtmlContent`, which sanitizes it | Typed math (`$…$`, `$$…$$`, as Jupyter writes it) is kept out of Markdown's way and handed on as `\(…\)` / `$$…$$` for KaTeX; dollars in code and prices ("$5 and $10") stay text. Pictures with relative addresses do not load. |
| Jupyter notebooks (`.ipynb`) | `NotebookViewer`: `readNotebook` (`lib/notebook.ts`, nbformat 4 and 3) → cells | Text cells as Markdown; code cells with their run number (`[3]:`) and source (no colors); outputs: pictures (PNG, JPEG, GIF, WebP, SVG as `data:` images), HTML (pandas tables, through `HtmlContent`), Markdown, plain text, stderr and errors (tracebacks without terminal colors) tinted red. A file that is not a notebook says so. |
| Video (`.mp4`, `.webm`, `.mov`…) and audio (`.mp3`, `.m4a`, `.wav`…) | `MediaViewer`: the browser's `<video>` / `<audio>` with its own controls, from the local copy (`media-src blob:`) | No zoom control. A format the browser cannot play says so; Download saves it. |
| `.doc`, `.ppt`, anything else | Message + Download button | No browser renderer exists for the old binary formats. |

**Toolbar:** page/slide indicator (PDF, DOCX, PPTX) with type-to-jump; zoom `− [100]% +` (type 25–500, Enter);
Download (the one primary button). Everything in it is a gray fill of the toolbar buttons' height (30px, `h-7.5`): the
page number box and the zoom control, which is one piece with the minus and plus icons at its ends, not outlined fields
between buttons. Keys: `+`/`-` zoom, `0` resets, `Esc` closes (or cancels an edit in a field). Shortcuts are ignored while
typing in an input.

**Zoom mechanics:** PDF re-renders at the new width (sharp); DOCX/PPTX/XLSX use CSS `zoom` (needs Firefox ≥ 126);
images scale their width; code changes font size. Zooming keeps the page you are reading (anchored on the middle of
the view).

**Page tracking (`usePagination`):** finds "page" elements inside the viewer's `[data-scroll-frame]` using
`PAGE_SELECTOR` (`[data-pdf-page]`, `.docx-wrapper > section`, `.pptx-preview-slide-wrapper`), and treats the most
visible one as current. It re-measures on scroll, resize, zoom and DOM changes.

**Constants worth knowing:** `ZOOM_PRESETS` (0.25–5), `PDF_TIMEOUT_MS` (60 s), `WORKER_OPEN_MS` (10 s),
`OFFICE_TIMEOUT_MS` (30 s), `MAX_SHEET_ROWS` (2,000), `MAX_SHEET_COLS` (200), PDF base width 800 px (`PdfViewer`).
