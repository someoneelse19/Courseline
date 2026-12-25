# Run it

## Requirements

- **Node 22.13 or newer** (22 LTS recommended). `pdfjs-dist` declares `>=22.13 || >=24` and Vitest 5 needs
  `>=22.12`. Node 20 can still install, build and run the app (with an `EBADENGINE` warning) but **cannot run the tests**.
- A Canvas account and a personal access token, or, on `extension-edition`, a Chrome-based browser with the extension in `extension/`
  loaded unpacked (see `extension/README.md`).
- For `npm run e2e` (`extension-edition` only) and `npm run visual`: Google Chrome (set `CHROME_PATH` if it is not in the
  usual place).
- A current browser: Chrome or Edge 111, Safari 16.4 or Firefox 128, or newer, because Tailwind 4 uses modern CSS (zoom in
  Word and PowerPoint previews needs Firefox 126).
- Internet during `npm install` (the spreadsheet library downloads from `cdn.sheetjs.com`, not from npm).

## Commands

```bash
npm install                # first time, and after package.json changes
cp .env.example .env       # then edit it (below)
npm run dev                # dev server, prints the URL (usually http://localhost:5173)
npm run typecheck          # tsc --noEmit  (strict; unused variables are errors)
npm test                   # run all tests once (Vitest); `npm run test:watch` re-runs on save
npm run build              # typecheck + production bundle in dist/
npm run preview            # serve dist/ locally
npm run connector          # the Claude desktop app connector: connector/courseline-canvas.mcpb (see connector/README.md)
npm run e2e                # dev only: the extension end to end in a real Chrome (needs npm run dev on 5173)
npm run visual             # screenshots of the main screens on a fake Canvas; --update, --compare (docs/cookbook.md)
./start-courseline.command # macOS: dev server on exactly 5173 (double-click works); OPEN=1 opens a tab, PORT=… another port
COURSELINE_EDITION=api npm run build   # the API-token edition, on any branch
```

If port 5173 is taken, Vite silently picks the next one (5174, ...). **Use the address printed in the terminal.** The
extension (`extension-edition`) only talks to the app on ports 5173–5180 and 4173 (`ALLOWED_PORTS` in `extension/bridge.js`), and
`npm run e2e` expects 5173 (`APP_URL` overrides it). `start-courseline.command` uses `--strictPort`, so it stops instead
of moving. Its "already running" check looks for the page title `<title>Courseline</title>` (both editions have it) and
Vite's dev client.

## On Windows

Courseline runs on Windows 10 and 11 the same way: it is plain Node and Vite, and nothing in the build needs macOS.
There is no double-click launcher like `start-courseline.command` (that one is macOS only), so start it from a terminal.
(These steps follow from how the project is built; they have not yet been run on a Windows machine. If one fails, add
what fixed it here.)

1. **Install Node 22 LTS** (22.13 or newer): the Windows Installer (`.msi`) from <https://nodejs.org>, or in a terminal
   `winget install OpenJS.NodeJS.LTS`. **Close and reopen the terminal**, then check with `node -v`.
2. **Get the code**: `git clone` it (Git for Windows: `winget install Git.Git`), or download the ZIP from GitHub and
   unzip it.
3. **Put it in a folder OneDrive does not sync**, such as `C:\dev\courseline`. When OneDrive backs up Documents or
   Desktop, it can hold or offload the ~25,000 files in `node_modules`, which makes `npm install` fail or everything
   slow (the same problem as iCloud on a Mac; see [Troubleshooting](troubleshooting.md)).
4. **Install, configure and start**, in PowerShell:

   ```powershell
   cd C:\dev\courseline
   npm install
   Copy-Item .env.example .env    # then edit it: notepad .env  (see below)
   npm run dev                    # prints the address, usually http://localhost:5173
   ```

   In Command Prompt (`cmd`) the copy is `copy .env.example .env`; the rest is the same.
5. Open the printed address in Chrome, Edge or Firefox. Stop the server with **Ctrl+C** (Command Prompt then asks
   "Terminate batch job (Y/N)?": answer `Y`).

To get what the macOS launcher does (port 5173 exactly, and stop instead of moving to another port when it is taken):
`npm run dev -- --port 5173 --strictPort`.

**Setting a variable for one command.** The `NAME=value npm run …` form in this guide is macOS/Linux shell syntax. On
Windows, put the variable in `.env` (it is read from there too), or:

| macOS / Linux | PowerShell | Command Prompt |
|---|---|---|
| `COURSELINE_EDITION=api npm run build` | `$env:COURSELINE_EDITION = "api"; npm run build` | `set "COURSELINE_EDITION=api" && npm run build` |
| `VITE_USE_DEV_PROXY=false npm run dev` | `$env:VITE_USE_DEV_PROXY = "false"; npm run dev` | `set "VITE_USE_DEV_PROXY=false" && npm run dev` |

A variable set this way stays for the rest of that terminal window (PowerShell: `Remove-Item Env:COURSELINE_EDITION`
clears it). In Command Prompt keep the quotes: without them `set X=api && …` stores `"api "`, with a trailing space.

**What differs on Windows**

- **The calendar's first weekday** comes from the browser's region, not from Windows's settings: only `npm run dev` on
  macOS reads it (`lib/systemClockServer.ts` returns nothing on other systems). The 12/24-hour clock is worked out in
  the browser; not tried on Windows. Both can be set in Settings → General → Date and time.
- **`npm run e2e`** (`extension-edition` only) looks for Chrome in its macOS place; set `CHROME_PATH` to Chrome's path, for
  example `$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"`. Not tried on Windows.
- **`npm run visual`** looks for Chrome in its usual Windows place too (`C:\Program Files\Google\Chrome\Application`);
  `CHROME_PATH` as above otherwise. Not tried on Windows.
- Everything else (`npm test`, `npm run typecheck`, `npm run build`, `npm run preview`, `npm run connector`) is the same.

## Environment variables (`.env`)

| Variable | Meaning |
|---|---|
| `VITE_CANVAS_BASE_URL` | Your school's Canvas address, e.g. `https://myschool.instructure.com`. Pre-fills the login form. **Also the dev proxy's target** — if you use the proxy, this must be correct. |
| `VITE_CANVAS_API_TOKEN` | Optional. If set (with the URL), skips the login screen. **Leave empty unless you understand the [security model](security.md).** |
| `VITE_USE_DEV_PROXY` | `true` routes all Canvas calls through the Vite dev server (see [The API client](subsystems/api-client.md)). Needed when the school's Canvas blocks browser (CORS) requests, and **required for file previews at schools that do**. Restart `npm run dev` after changing. While it is on, every token-mode call goes to `VITE_CANVAS_BASE_URL`, **whatever address is typed on the login screen** (a sign-in to a fake Canvas still reaches the real one). The extension does not use it. |
| `COURSELINE_EDITION` | Optional. `api` makes `npm run dev` and `npm run build` the API-token edition on any branch (see [Branches and editions](branches-and-editions.md)). Read only by `vite.config.ts`, from `.env` or the shell; not `VITE_`-prefixed, so it is not put in the bundle. Ignored when tests run. |

`.env` is git-ignored. `VITE_*` variables are **inlined into the built JavaScript** — never build for distribution
with a real token in `.env`.

## Getting a token

Canvas → Account → Settings → Approved Integrations → **+ New Access Token**. Set an expiry. Copy it immediately.
Some schools disable personal tokens; then use the browser extension on `extension-edition` ([Setting it up](subsystems/extension-mode.md#setting-it-up-and-what-it-shows)), or
OAuth2, which is not implemented. The API-token edition on `main` has no way in without a token (the choices are in
[Security, open decisions](security.md#open-decisions-the-owners)).

## Before you change anything

Run `npm run typecheck && npm test && npm run build` once so you know the starting point is green, and commit often.
All three also run in CI (`.github/workflows/ci.yml`) on every push to `main` and on every pull request; a push to
`extension-edition` alone does not start it, so run them yourself there after merging `main` in. When you change the
extension or the screens it feeds, also run `npm run e2e` on `extension-edition` (with `npm run dev` running on 5173).
