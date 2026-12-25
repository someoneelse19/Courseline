# Conventions

- **TypeScript is strict**; unused locals/parameters fail the build. Run `npm run build` before considering a change
  done.
- **Comments:** only for non-obvious *why* (a Canvas quirk, a workaround). Do not narrate what code does.
- **Data access:** pages → hooks → `useQuery` → the `api` from `useApi()`: `api/canvas/` → `client.ts` with a token, or
  `extension/extensionApi/` (the same `CanvasApi` type, built from captured data) in extension mode. A new endpoint
  needs both (TypeScript enforces it), or `needsToken` in `extensionApi/createExtensionApi.ts`. No `fetch` in components.
- **Untrusted content:** Canvas HTML via `HtmlContent`; file bytes read from the local blob; labels, message bodies and
  spreadsheet cells rendered by React as text (never as HTML).
- **Naming:** hooks `useThing`; Canvas endpoint functions `getThing`; cache keys `thing:<ids>`; storage keys
  `courseline.<name>`.
- **Styling:** `neutral-*` grays, `accent-*` brand, `dark:` twin on every colored class, status colors only for status.
- **Error sentences** of our own (`api/client.ts`) go through `t()` where the error is made; what Canvas says is shown as it came.
- **Error handling:** API errors flow through `useQuery.error` → `<ErrorMessage>`. Handle expected failures
  (hidden tabs) in `api/canvas/`, not in components.
- **Accessibility:** interactive elements are real buttons/links with labels; charts have a table view; keyboard
  support on custom controls.
- **Commit** small, working steps (see [Before you change anything](getting-started.md#before-you-change-anything)).
- **Branches and editions:** work on `main` (the API-token edition, the trunk), then merge `main` into
  `extension-edition` (the full app, with the extension) when it should catch up; never the other way (see
  [Branches and editions](branches-and-editions.md)). `edition.json` is the only other difference (`"apiOnly": false` on
  `extension-edition`): never edit it on `main`, so a merge keeps `extension-edition` the full app. Anything that looks for or talks to the extension goes behind `API_ONLY`
  from `src/edition.ts`. To see the API-only app on `extension-edition`, run `COURSELINE_EDITION=api npm run dev` (or build with
  it). Tests always run the full app; to test the API-only path, mock `../edition` as `LoginPage.apiOnly.test.tsx` does.

## File size and folders

Small files are easier to find your way in, review and merge, for people and for AI assistants (which read whole files).

- **Aim for under about 500 lines, and split before 1,000.** Split by topic, not by line count: one viewer, one menu or
  one kind of data per file. Dictionaries (`src/i18n/`) and generated files are exempt.
- **A split file becomes a folder of the same name** with an `index.ts` that exports only what other folders use, as in
  `components/FileViewer/`, `lib/officeChart/` and `extension/extensionApi/`. Import sites do not change
  (`'./FileViewer'` finds the folder). Inside the folder, import the file you need, not `index.ts`; other folders
  import only `index.ts`. Tests go in the folder too.
- **Move code in its own commit**, without changing it, so a review can tell a move from an edit.

## Documentation

`DEVELOPER_GUIDE.md` is the index; every topic has one page in `docs/`. A fact lives in one place and other pages link
to it. When a change alters something documented, update that page in the same commit: the file's row in `docs/file-map/`,
how it works in `docs/subsystems/`, a Canvas surprise in [Canvas quirks](canvas-quirks.md). A new page gets a row in the
index. Link with relative paths (`[Grades](subsystems/grades.md)`), not section numbers.

## Keeping it stable while you add features

The app is in real use, so treat every change as something a student will hit tomorrow.

1. **One feature or fix per branch**, merged only when CI is green (`npm run typecheck`, `npm test`, `npm run build`).
   CI runs on pushes to `main` and on pull requests, not on pushes to `extension-edition`, so run the three commands
   yourself there after merging `main` in.
2. **Add a test with every fix.** If it was a bug, write the test that would have caught it first. Canvas data shapes go in
   `api/canvas/` (`createCanvasApi.test.ts`) using realistic JSON; pure logic goes next to the code in `lib/`.
3. **Check UI changes in a browser**, on a real course, in light and dark mode and at phone width. Tests do not look at
   pixels.
4. **A five-minute smoke test before publishing a change**: log in; open a course; open the Pages tab; open one PDF, one
   Word, one Excel and one PowerPoint file; open the grades page and type a what-if score; open an assignment; open Messages and one conversation. For `main` (or with
   `COURSELINE_EDITION=api`), also check that the login page shows only the token form and the sidebar has no extension
   status.
5. **Touching a Canvas response?** Update its topic's file in `api/types/`, then the endpoint in its topic's file in `api/canvas/`, then add a test. Handle
   hidden or missing data (many courses hide tabs and grades) instead of assuming it exists.
6. **Update dependencies deliberately**, one at a time (`npm outdated`), re-running the three commands. The PDF, Excel
   and PowerPoint libraries change APIs between major versions.
7. **Tokens and secrets**: never commit `.env`; tokens expire, so a login that suddenly fails usually just needs a new one.
