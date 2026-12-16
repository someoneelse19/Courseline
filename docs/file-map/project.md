# File map: project root, entry points and connector

## Root

| File | Purpose |
|---|---|
| `index.html` | HTML shell. Carries `<meta name="courseline-app">`, which tells the extension's `bridge.js` that this page is the app (the API-token build removes it). Contains an **inline script** that applies the saved dark mode, accent color and accessibility settings (`courseline.a11y`: the `data-contrast` and `data-font` attributes) *before first paint* (prevents a flash), after moving settings saved under the app's old name (`better-canvas.*` keys) to `courseline.*`. Keep it in sync with `ThemeContext.tsx` and `lib/a11y.ts`. |
| `edition.json`, `src/edition.ts` | The edition switch. `"apiOnly": true` (the `main` branch), or `COURSELINE_EDITION=api` at build time, makes the API-token edition: `vite.config.ts` defines `__API_ONLY__`, drops `<meta name="courseline-app">` (so `extension/bridge.js` ignores the page), and `API_ONLY` turns off `extensionInstalled()`, the extension sign-in, the sidebar status, the pinned-course sync, the extension's "open the plan" request and the Settings extension cards. Tests always run the full app (`mode === 'test'`); `LoginPage.apiOnly.test.tsx` mocks the switch. Keep `edition.json` out of `main` → `extension-edition` merges by never editing it on `main`. |
| `vite.config.ts` | Vite + React + Tailwind plugins, and the Vitest config (jsdom; runs `src/**/*.test.{ts,tsx}` and `extension/**/*.test.js`). Defines the optional **dev proxy** (`/canvas-proxy` → `VITE_CANVAS_BASE_URL`, with `followRedirects`, and without the browser's `Cookie` header; only when `VITE_USE_DEV_PROXY=true`), the CSP meta tag (from `lib/csp.ts`), the `courseline-clock` meta tag (dev server only: the Mac's time settings, from `lib/systemClockServer.ts`), and the edition: `__API_ONLY__`, plus removing `<meta name="courseline-app">` in the API-token edition (see `edition.json`). Raises the chunk-size warning to 1,400 KB because the file viewers are separate, lazily loaded chunks. Serves PDF.js's decoders, fonts and character maps at `/pdfjs/` and copies them into the build (`pdfjsAssets`; see [The file viewer](../subsystems/file-viewer.md)). |
| *(no `tailwind.config.js`)* | Tailwind 4 is configured in CSS, in `src/index.css` (`@theme`, `@custom-variant`, `@source`), and runs as a Vite plugin. There is no PostCSS config either. |
| `tsconfig.json` | Strict TypeScript, **`noUnusedLocals` and `noUnusedParameters` on** (an unused import fails the build). |
| `.env`, `.env.example` | Environment (see [Run it](../getting-started.md)). |
| `package.json`, `package-lock.json` | Scripts (`dev`, `build`, `preview`, `typecheck`, `test`, `test:watch`, and `e2e` on `extension-edition` only), dependencies, and Node 22.13 or newer (`engines`). The lock file pins the exact versions `npm ci` installs. |
| `start-courseline.command` | macOS launcher (double-click it, or `./start-courseline.command`; on Windows see [On Windows](../getting-started.md#on-windows)). Finds Node 22.13 or newer (on `PATH`, then nvm, Volta, fnm, Homebrew, `/usr/local` and Raycast's bundled Node), says so and stops if Courseline is already running on the port (the page has the title `<title>Courseline</title>`, which both editions have, and Vite's client answers), stops if something else holds the port, and starts Vite on 5173 with `--strictPort` (the extension only talks to 5173-5180 and 4173). `PORT=` picks another port; `OPEN=1` also opens a browser tab. Gives Vite an input that stays open when there is no terminal. It runs whichever edition the checked-out branch has. |
| `e2e/` | End-to-end test of the extension in a real Chrome (`npm run e2e`, with `npm run dev` already running; `CHROME_PATH` if Chrome is not in the usual macOS place). `run.mjs` holds the checks, `harness.mjs` starts Chrome with the unpacked extension and drives it, `cdp.mjs` is a dependency-free DevTools Protocol client, and `mock-canvas.mjs` is a fake Canvas over HTTPS. The certificate, browser profile and screenshots it makes are git-ignored. `extension-edition` only: `main` has no `e2e/` (nor the extension it tests). |
| `public/favicon.svg` | The browser-tab icon (`index.html` links it). |
| `DEVELOPER_GUIDE.md`, `docs/` | The developer documentation: the guide is the index, and each topic is one page in `docs/` (`docs/subsystems/` for how each part works, `docs/file-map/` for what each file is). The same on `main` and `extension-edition`. |
| `CLAUDE.md` | Short instructions AI coding assistants load by themselves: commands, the rules that matter, and where to look in `docs/`. |
| `README.md` | The public overview: the two editions (`main` is API-token only, `extension-edition` adds the extension), what it does, screenshots, using it without a token (`extension-edition` only), setup, security, status, Canvas API notes, license and contributing. |
| `.github/workflows/ci.yml` | CI: `npm ci`, typecheck, tests, build on Node 22, on pushes to `main` and on every pull request (a push to `extension-edition` alone does not run it). The build step builds whichever edition the branch's `edition.json` says; the tests always run the full app. |
| `.gitignore` | Keeps `.env` (and `.env.local` variants), `node_modules`, `dist`, `coverage`, `.claude/`, logs, OS/editor files, sample Office files in `src/test/`, and the e2e test's generated certificate, browser profile and screenshots out of Git. |
| `.claude/` | Claude Code settings for this folder (git-ignored; not part of the app). |
| `docs/screenshots/` | The README's images. They were taken from a fake Canvas with made-up course data. |
| `LICENSE.md` | Courseline Personal Use License 1.0.0: PolyForm Noncommercial 1.0.0 with the noncommercial-purpose and noncommercial-organization grants replaced by personal use by individuals only. Organizations (schools, edtech companies, non-profits, governments) need a separate written license. |

## Other

| File | Purpose |
|---|---|
| `src/main.tsx` | Entry point, provider stack. |
| `src/App.tsx` | The router and auth gate. |
| `src/index.css` | **Tailwind configuration** and global CSS: the **color roles** (`@theme inline`: `page`, `surface`, `surface-2`, `fill`, `fill-strong`, `separator`, `edge`, `control`, `label`, `muted`, `faint`, with their light and dark values; see [Settings](../subsystems/settings-and-theme.md)), the `tint` utility, `@theme` (the `accent-*` colors), `@custom-variant dark`, `@source` (what Tailwind scans), base fixes (pointer cursor, placeholder color, one accent focus ring), the default accent CSS variables, and styles for rendered Canvas HTML (`.canvas-html`). |
| `src/vite-env.d.ts` | Types for `import.meta.env`, the `__API_ONLY__` constant `vite.config.ts` defines (read it through `src/edition.ts`), and the PDF.js legacy build imports. |

## `src/connector/` and `connector/` — the Claude desktop app connector

A local MCP server the Claude desktop app runs, so a normal Claude chat (on the student's Claude plan, no API key) can read
their Canvas with their token. Read-only. Install and limits: `connector/README.md`.

| File | Purpose |
|---|---|
| `src/connector/tools.ts` | The 12 tools (`list_courses`, `get_upcoming`, `get_course_outline`, `list_assignments`, `get_assignment`, `get_grades`, `list_pages`, `read_page`, `list_files`, `read_file`, `list_announcements`, `search_course`) on top of `createCanvasApi` and the AI-export code (`buildCourseExport`, `gatherGrades`, `readQuizResult`). Courses by id or name (`resolveCourse`); 5-minute cache (`makeCache`); Canvas file links become `file:<id>` for `read_file`; long files in 60k-character pieces; images returned as images. |
| `src/connector/protocol.ts` | JSON-RPC/MCP by hand: `initialize`, `ping`, `tools/list`, `tools/call`; tool failures come back as `isError` results with a plain reason (bad token → how to make a new one). |
| `src/connector/main.ts` | Entry: stdin/stdout lines, `console.*` sent to stderr (stdout is the protocol), jsdom's `DOMParser` and PDF.js's in-process worker for the browser-written shared code. Reads `CANVAS_BASE_URL` / `CANVAS_TOKEN`. |
| `connector/build.mjs`, `connector/manifest.json` | esbuild bundle into `connector/server/index.mjs` (where the manifest points, so `connector/` is itself an unpacked extension) (stubs `?url` and `pdfjsAssets`, inlines jsdom's default stylesheet, drops its sync-XHR worker), then zips it with the manifest into `connector/courseline-canvas.mcpb`. The manifest asks for the Canvas address and token (stored in the keychain). Build output is git-ignored. |
