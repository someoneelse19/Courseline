# Dependencies

| Package | Why | Notes |
|---|---|---|
| `react`, `react-dom`, `react-router-dom` (7) | UI + routing | Version 7 clears an open-redirect advisory in 6.x; the app uses only `BrowserRouter`, `Routes`, `Route`, `Link`, `NavLink`, `Navigate` and the `use*` hooks, which are unchanged. |
| `dompurify` | Sanitizing instructor HTML (`HtmlContent`) and the rich-text editor's output before it is submitted (`cleanEditorHtml` in `lib/editorHtml.ts`, an allowlist of tags, styles and classes) | Security-critical: keep updated. Spreadsheets and messages do not use it: they are drawn as text |
| `pdfjs-dist` | PDF rendering, and PDF text for the Claude connector (`lib/extractText.ts`) | Needs Node ≥ 22.13 for installs. Pinned ≥ 6.2.108 because 5.6.83–6.2.107 has a high-severity advisory (code execution from a malicious PDF). The code uses the **legacy** build and imports the worker with Vite's `?url`. |
| `docx-preview` | Word rendering | |
| `xlsx` (SheetJS) | Spreadsheet values and number formats, for the viewer and the Claude connector's file text (the formatting is read by `lib/xlsxStyles.ts`, not SheetJS) | **Installed from `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`**, not npm: the npm copy (0.18.5) has high-severity advisories and no fix. To update, change the URL. |
| `pptx-preview` | PowerPoint rendering (its ECharts charts are replaced, see `lib/pptxCharts.ts`) | Pulls in `echarts`, which has a moderate XSS advisory in a chart type (`Lines` series with tooltips) that PowerPoint rendering does not use. |
| `@fontsource/opendyslexic` | The dyslexia-friendly font of Settings → Appearance → Accessibility (`main.tsx` imports its Latin 400 and 700) | OFL-1.1. Bundled, not fetched from a CDN; the browser downloads the files only once the font is switched on. |
| `marked` | Markdown → HTML for the file viewer's `.md` and notebook previews (`lib/markdown.ts`) | MIT. Its HTML always goes through `HtmlContent` (DOMPurify); the version follows the copy Monaco already brings (14.x), so there is one to audit. |
| `katex` | Draws LaTeX typed into Canvas content (`lib/math.ts`) | MIT. Loaded only when a screen has typed math. Safe mode (`trust: false`) is what makes it fine for untrusted text; keep it. |
| `jszip` | Opens and writes zips: `presentation.xml` for the slide aspect ratio, the decks and documents rewritten for their libraries (`lib/pptxPrepare.ts`, `lib/docxPrepare.ts`), the spreadsheet formatting parts (`lib/xlsxStyles.ts`), the charts in Word and PowerPoint files (`lib/docxCharts.ts`, `lib/pptxCharts.ts`), Word and PowerPoint text for the Claude connector (`lib/extractText.ts`), and the AI-export zip (`lib/courseExportRunner.ts`, now only in its tests since the tab was removed) | Also a dependency of `pptx-preview`. |
| `@monaco-editor/react` | Code viewer | Loads the editor assets from a CDN at runtime. |
| `@tiptap/*` (`react`, `pm`, `core`, `starter-kit`, `extensions`, `extension-text-style`, `-text-align`, `-subscript`, `-superscript`, `-table`, `-image`) | The text-entry editor (`components/RichTextEditor/`), on ProseMirror | MIT. Pinned to one exact version for all (3.32.3); update them together. Lazy-loaded with the editor. |
| `vitest`, `jsdom` | Test runner and the simulated browser it runs in | Configured in `vite.config.ts` (`test:`) |
| `vite` (6.4), `@vitejs/plugin-react`, `typescript`, `tailwindcss` (4) with `@tailwindcss/vite`, `@types/node` | Build tooling (`@types/node` types `vite.config.ts` and the dev server's `lib/systemClockServer.ts`) | Vite is kept on 6.4.x: versions up to 6.4.2 have path-traversal advisories fixed in 6.4.3+, and Vitest 5 supports 6.4+. |

`npm audit` currently reports **no critical and no high findings** (checked December 15, 2026, after updating
`dompurify` to 3.5.0, `react-router` to 7.18.7, `vite` to 6.4.6, `ws` to 8.23.2 and `monaco-editor` to 0.58.0; and
again December 16, after `npm audit fix` moved `semver`, which only Babel's build tooling uses, to 6.3.2 for a moderate
ReDoS advisory). CI runs
`npm audit --audit-level=high`, so a new high or critical finding fails the build. Three moderate findings remain, and
none is fixable without breaking something or reachable from this app: `echarts` and `uuid` come in through
`pptx-preview` (an XSS in a chart type, 'Lines' series with tooltips, that PowerPoint rendering never uses; and a
buffer-bounds issue in uuid forms the library does not call, since it only calls `v4()` with no arguments). `monaco-editor`
pins its own copy of `dompurify`; the `overrides` entry in `package.json` (`"dompurify": "$dompurify"`) makes it use the
app's patched one instead, so update the direct dependency and Monaco follows. Dependabot will list the moderate items;
they are known and accepted. Do not run `npm audit fix --force` blindly: it makes breaking major upgrades (for `pptx-preview` it would even downgrade).
