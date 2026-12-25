# Branches and editions

Two editions are built from this one codebase. `main` is the trunk: the API-token edition, the one in daily use, and
where all work happens. `extension-edition` is a fork of `main` that adds the browser extension back; it follows `main`
by merging it in, and nothing flows the other way. The branches differ only in `edition.json`, and in what
`extension-edition` adds: the browser extension (`extension/`), its real-Chrome test (`e2e/`) and the `e2e` script in
`package.json`.

| Branch | `edition.json` | What it builds |
|---|---|---|
| `extension-edition` | `"apiOnly": false` | The full app: token sign-in **and** the browser extension (`extension/`) as a second way in. Follows `main`; commit here only changes to `extension/` and `e2e/`. Extension development is paused (Nov 19, 2026). |
| `main` | `"apiOnly": true` | The trunk: all work happens here. The **API-token edition**: sign-in by access token only, and the app never looks for or talks to the extension. `vite.config.ts` removes `<meta name="courseline-app">` from the page (so `extension/bridge.js` ignores it) and defines `__API_ONLY__`, which `src/edition.ts` exports as `API_ONLY` (see the `edition.json` row in [File map](file-map/project.md#root) for what it turns off). The browser extension's `extension/` folder, its `e2e/` test and the `e2e` script are not on it (the app-side `src/extension/` stays: the app imports it, and `API_ONLY` keeps it switched off). |

The switch applies to `npm run dev` as well as `npm run build`. `COURSELINE_EDITION=api` makes either one API-only on any
branch. Tests always run the full app (Vite mode `test` ignores both switches), so every feature is tested on both
branches; `src/pages/LoginPage.apiOnly.test.tsx` mocks `API_ONLY` to test the API-token login page.

Release flow: work and commit on `main`, then bring the changes into `extension-edition` when you want the full app
up to date (CI does not run on `extension-edition`, so check it by hand).

```bash
git checkout main       # commit here; git push origin main starts CI: typecheck, tests, and a build of the API-token edition
git checkout extension-edition
git merge main          # brings main's new commits; extension/, e2e/ and edition.json stay as they are
npm run typecheck && npm test && npm run build
git push origin extension-edition
git checkout main
```

The merge is an ordinary one: `main` never has `extension/`, `e2e/` or a changed `edition.json` in its new commits, so
there is nothing to take back out. If `main` edits the lines next to the `e2e` line in `package.json`'s scripts, the
merge conflicts once: keep both, with the `e2e` line. Any other conflict: fix it, `git add` it, and `git commit --no-edit`.

**Never edit `edition.json` on `main`.** Then only `extension-edition` has changed it (to `"apiOnly": false`), and every
merge keeps its version. If it ever does change on `main`, check after the merge that
`git show extension-edition:edition.json` still says `"apiOnly": false`.

**Never merge `extension-edition` into `main`**: it would put `extension/`, `e2e/` and `"apiOnly": false` on `main`. A
change to shared code (`src/`, docs, config) goes on `main` even when the extension needs it, then reaches
`extension-edition` through the merge; only changes inside `extension/` and `e2e/` are committed on `extension-edition`.

The two branches were called `dev` (the full app, where work used to happen) and `main` until Nov 19, 2026, when `dev`
was renamed and the direction flipped; older commits say "Merge branch 'dev'".

## Publishing to GitHub

`.gitignore` excludes `node_modules`, `dist`, `coverage`, `.env` (secrets), `.claude/` (local Claude Code settings), sample Office files in `src/test/` (personal documents used to check the viewer by eye), the
e2e test's generated files (`e2e/*.pem`, `e2e/.san.cnf`, `e2e/.profile/`, `e2e/screenshots/`) and editor/OS files.

The repository is on GitHub as `origin`, with both `main` and `extension-edition` pushed. To put it in a new repository, push both
branches:

```bash
git status                              # read the list: no .env, no node_modules, no .claude
# create an EMPTY repository on github.com (start Private), then:
git remote set-url origin git@github.com:<you>/courseline.git
git push -u origin main extension-edition
```

Checklist before making it public:

- `git ls-files | grep -E '^\.env$|\.claude|node_modules'` prints nothing.
- You have **no real token** in `.env.example` (it holds placeholders only).
- The `LICENSE.md` is the Courseline Personal Use License 1.0.0 (adapted from PolyForm Noncommercial 1.0.0: individuals
  may use it for themselves only; no use by or for schools, companies or any other organization, commercial or not,
  without a separate written license). Check the `Required Notice:` line at the top has the name you want shown publicly.
- Check the CI run for `main` goes green on GitHub (it runs on pushes to `main` and on pull requests, and installs with
  `npm ci`, which needs internet access to `cdn.sheetjs.com`).
- Remember that courseline.app is open to every student while the token is still kept in the browser (risk 1, open):
  see [who the site is for](security.md#who-courselineapp-is-for).
