# Cookbook: how to change anything

Recipes: [Add a new top-level screen](#add-a-new-top-level-screen) ·
[Add a new tab inside a course](#add-a-new-tab-inside-a-course) ·
[Add or change a test](#add-or-change-a-test) ·
[Fetch a new kind of Canvas data (end to end)](#fetch-a-new-kind-of-canvas-data-end-to-end) ·
[Add to Messages](#add-to-messages) ·
[Make a request that is not a plain JSON call](#make-a-request-that-is-not-a-plain-json-call) ·
[Change the default accent color or the preset list](#change-the-default-accent-color-or-the-preset-list) ·
[Change colors, fonts, spacing or other design tokens](#change-colors-fonts-spacing-or-other-design-tokens) ·
[Change how long data is cached](#change-how-long-data-is-cached) ·
[Change the grade calculation](#change-the-grade-calculation) ·
[Add support for another file type in the viewer](#add-support-for-another-file-type-in-the-viewer) ·
[Change viewer limits and defaults](#change-viewer-limits-and-defaults) ·
[Persist a new user setting](#persist-a-new-user-setting) ·
[Add a settings section](#add-a-settings-section) ·
[Add or change a translatable string](#add-or-change-a-translatable-string) ·
[Show a date or time](#show-a-date-or-time) ·
[Change the sidebar or header](#change-the-sidebar-or-header) ·
[Try the sign-in of courseline.app](#try-the-sign-in-of-courselineapp) ·
[Point the app at a different Canvas / change the proxy](#point-the-app-at-a-different-canvas--change-the-proxy) ·
[Change how Canvas HTML is cleaned](#change-how-canvas-html-is-cleaned) ·
[Change course colors](#change-course-colors) ·
[Update dependencies](#update-dependencies) ·
[Build for production](#build-for-production) ·
[Keep a feature out of the API-token edition](#keep-a-feature-out-of-the-api-token-edition) ·
[Try the API-token edition locally](#try-the-api-token-edition-locally) ·
[Ship a change, and bring it to the full app (extension-edition)](#ship-a-change-and-bring-it-to-the-full-app-extension-edition) ·
[Change what Sync now opens, or its pace](#change-what-sync-now-opens-or-its-pace)

## Add a new top-level screen

1. Create `src/pages/MyPage.tsx` exporting a component. Do not add outer padding.
2. In `App.tsx`, load it on demand: `const MyPage = lazyPage(() => import('./pages/MyPage'), 'MyPage');`, then add
   `<Route path="my-page" element={<MyPage />} />` inside the `<Route element={<Layout />}>` block.
3. Add a `<NavLink>` in `components/Sidebar.tsx` (with an icon from `navIcons` in `components/icons.tsx`, and its label
   in `t()`).
4. A screen that fills the whole area and scrolls its own panes (like Messages) gets no page padding: extend the
   `fullBleed` check in `components/Layout.tsx` with its path.
5. Add the route and a few words it shows to the `it.each` table in `App.test.tsx`, so the smoke test renders it.

## Add a new tab inside a course

1. Create the page component (it renders below the course header, so no title needed).
2. In `App.tsx`, declare it with `lazyPage(...)` (as above) and add a child route under `courses/:courseId`:
   `<Route path="quizzes" element={<CourseQuizzesPage />} />`.
3. In `components/CourseTabs.tsx`, add an entry to `tabs`:
   `{ to: \`${base}/quizzes\`, label: t('Quizzes'), active: pathname.startsWith(\`${base}/quizzes\`) }`.
   Order in the array is the order on screen. The first tab (Pages) uses the bare course URL as the default.

## Add or change a test

Tests live next to the code (`thing.ts` → `thing.test.ts`) and run with `npm test`. Pure logic (`lib/`) needs nothing
special. For anything that calls Canvas, use the helper in `src/test/fakeFetch.ts`:

```ts
import { installFetch, json } from '../test/fakeFetch';
const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/courses' ? json([{ id: 1, name: 'Bio' }]) : undefined));
// ...call the code, then assert on the result and on `calls` (URLs, headers, bodies)
```

Unmatched requests get a 404, so a missing route fails loudly. Remember `afterEach(() => vi.unstubAllGlobals())`.
For components, render with `react-dom/client` inside `act` (see `SubmissionForm.test.tsx`) and mock
`../context/AuthContext` so no provider is needed. After fixing a bug, add the test that would have caught it.

Tests always run the full app, on both branches: `vite.config.ts` turns the edition switch off in Vitest's `test` mode,
so `edition.json` saying `"apiOnly": true` on `main` changes nothing here. To test what the API-token edition shows,
mock the switch as `pages/LoginPage.apiOnly.test.tsx` does: `vi.mock('../edition', () => ({ API_ONLY: true }))`. The
extension's own logic is tested by `extension/**/*.test.js` (plain JS, run by the same `npm test`; `extension-edition` only, since
`main` has no `extension/`). `npm run e2e` (a real
Chrome with the unpacked extension against a mock Canvas; start `npm run dev` first) is separate: neither `npm test` nor
CI runs it, and it exists only on `extension-edition` (`main` has no extension to test).

A test must pass on a busy computer: wait for the event itself (a save that came through), not for a time to pass or a
number of frames. A test that opens a screen through `App` imports that page at its top, so loading it is not in the
test's time.

## Check how the screens look

`npm run visual` takes screenshots of the main screens (the dashboard, the course list, a course's Pages tab, its
assignments, one assignment, its grades, files, people and announcements, its assignments by unit, all assignments, the calendar,
Messages, Groups, Settings with its Account tab, a quiz being taken, and four dropdowns open), each in light, dark and phone size, on a fake Canvas: the smoke test's (`src/test/fakeCanvas.ts`) plus what
the screens look empty without (`visual/fakeBrowser.ts`, which also skips the first run unless the address has `?welcome`: an assignment due that week, a lecture, a conversation, a quiz with an attempt open, the planner, units, the Canvas account's settings), on a
fixed "today" (Monday, Oct 5, 2026, Madrid time). It takes about two minutes and needs Google Chrome (`CHROME_PATH`
for another Chrome or Chromium). It starts a Vite server of its own (port 5196 or the next free one, with its own module
cache and without `.env`), so a running `npm run dev` is left alone, and Chrome can reach nothing but that server.

To see what a change did to the screens:

1. Before the change: `npm run visual -- --update` keeps the screenshots as the baseline (`visual/baseline/`).
2. After it: `npm run visual -- --compare` lists the screens that changed and puts a picture of each change next to its
   screenshot in `visual/screens/` (`<screen>.diff.png`: the new screen faded, what changed in red). It exits with 1
   when a screen changed.
3. Look at the screenshots and the pictures. When the changes are the ones you meant, run `--update` again.

`npm run visual -- --phone` takes no screenshots: it opens each screen at 320 and 390 px wide and lists what reaches past
the sides of the phone (the page would scroll sideways) and the fields with text under 16 px (iOS zooms in when one is
tapped), and exits with 1 if it found any; `--strips` also lists the boxes that scroll sideways on purpose (tab bars).
`--dropdowns` takes every other dropdown and menu of the app instead, open, and some closed again on a long name (also at phone
size in dark), on a fake Canvas with more in it (`visual/moreData.ts`, any address with `?more`).
`--height=1800` takes them in a taller window.
`--only=grades,calendar` takes only the screens whose names contain one of those (with `--update`, it replaces only
those in the baseline); `--serve` only serves the app on the fake Canvas, to click through it in a browser. The baseline
is not committed: screenshots depend on the computer's fonts and Chrome version, so compare on the computer that took
it. To add a screen, add it to `SCREENS` in `visual/check.mjs` (with the buttons to press first, to photograph something open), and its data to `visual/fakeBrowser.ts` when the shared
fake does not have it. Neither `npm test` nor CI runs this check.
`--language=es` and `--accent=#16a34a` take the screens in another language or accent.

## Fetch a new kind of Canvas data (end to end)

1. **Type it** in its topic's file in `api/types/` (only the fields you use); `api/types` exports them all.
2. **Endpoint:** add a function to the object its topic's file returns in `api/canvas/` (`courses.ts`, `assignments.ts`,
   `modules.ts`, `messages.ts`, `people.ts`, `discussions.ts`, `account.ts`, `calendar.ts`), e.g. in `assignments.ts`
   `getQuizzes: (courseId: number) => client.getAll<Quiz>(\`/courses/${courseId}/quizzes\`)`.
   Use `client.getAll` for lists, `client.get` for one object, `client.send` for writes. Check
   [Canvas quirks](canvas-quirks.md) first: some obvious endpoints have traps (the account-wide `/announcements` only covers
   a window around today, so `getAnnouncements` asks the course's `discussion_topics` instead).
3. **Hook:** add to its topic's file in `hooks/useCanvasData/` (all exported from `hooks/useCanvasData`):
   ```ts
   export function useQuizzes(courseId: number) {
     const api = useApi();
     return useQuery(`quizzes:${courseId}`, () => api.getQuizzes(courseId));
   }
   ```
   The key **must contain every input** to the fetcher.
4. **Use it:** `const { data, error, refetch } = useQuizzes(id); if (error) return <ErrorMessage .../>; if (!data) return <Spinner />;`
5. If a call is expected to fail for some courses (hidden tab), follow `getCourseFiles` and return `null` on
   `forbidden`/`not_found`/`unauthorized`.
6. **Extension mode:** `createExtensionApi` in `src/extension/extensionApi/createExtensionApi.ts` returns the same `CanvasApi` type, so the
   typecheck fails until it has the same function. **While extension development is paused (since Nov 19, 2026)** a new
   function gets `needsToken` there and nothing more, and the feature checks `useAuth().source === 'token'` (or
   `useCanvasDecides()`) before calling it, so extension mode keeps working as before without it (as
   `getSubmissionReadStates` does). When work on the extension resumes, the full recipe: answer from what was captured (`ds.items('quizzes', courseId)`; an
   address with no route in `ROUTES` in `extension/lib/capture.js` is still kept, as kind `other` with its `route`), throw
   `notSynced(...)` when nothing was captured, or `hiddenByCanvas(...)` when `hidden(courseId, section)` says the course
   menu leaves that tab out. A write or a file download is `needsToken`. If Sync now should load it, the Canvas page that
   requests it goes in `COURSE_PAGES` or `EXTRA_COURSE_PAGES` in `src/extension/pullPlan.ts`; for a freshness chip, add
   its kinds to `FRESHNESS_TYPES` in `extensionApi/freshness.ts`.

## Add to Messages

Messages follows the usual data path in both modes. Its code is in `api/canvas/messages.ts`, and under an `Inbox` comment in
`hooks/useCanvasData/messages.ts` and `src/extension/extensionApi/createExtensionApi.ts`; the screen is `pages/MessagesPage/`.

1. **Reads:** a function in `api/canvas/messages.ts` and a hook. Keys in use: `conversations:inbox`, `conversations:sent`,
   `conversations:unread` (the sidebar badge, which `Sidebar.tsx` also reloads every 60 s while the tab is visible),
   `conversations:<scope>|<filter>` (other folders and filtered lists, `conversationsKey`), `conversation:<id>` and
   `recipients:<courseId>`. In extension mode, answer from `mailFrom(snapshot.records)`, which merges Canvas's own Inbox
   (GraphQL) with REST-shaped records. Canvas loads a thread only when it is clicked, so threads reach the extension
   through `refreshMail` (opening Messages), not through Sync now.
2. **Writes:** after any change, call `useMailRefresh()` (in `MessagesPage/mailActions.ts`) so the lists, the unread count and the
   open thread reload in place (every `conversations:` key, with `refreshStartingWith`; a folder reads only as many pages as it shows); for an
   instant change first, see `useConversationAction`. In extension mode a write either rejects with `needsToken` or is sent by the extension,
   which on purpose accepts only a reply or a new message: anything else means changing `cleanSendRequest` and
   `sendRequestFor` in `extension/lib/message.js` (and its tests), the path check in the `send` handler of
   `extension/inject.js`, and [risk 17](security.md#risk-register). `markConversationRead` does nothing in extension mode
   (threads are read with `auto_mark_as_read=false`, so Canvas keeps its own read state).
3. **Display logic** that needs no React (days, runs, names, labels, times) goes in `lib/messages.ts`, tested in
   `lib/messages.test.ts`. Bodies are plain text: show them through `linkify`, never as HTML.
4. **Attachments:** at most 10 files and 25 MB per message, set in two places that must stay equal: `MAX_FILES` /
   `MAX_FILES_BYTES` in `components/Composer.tsx` and in `extension/lib/message.js`. With a token they are uploaded by
   `uploadAttachments` in `api/canvas/messages.ts`; in extension mode they travel as base64 (`filesForExtension`) and `inject.js`
   uploads them from the Canvas tab.

## Make a request that is not a plain JSON call

Add a method to `api/client.ts` (like `getBlob` or `uploadFile`; `uploadFile` takes extra slot fields, such as the
`parent_folder_path` Messages passes) and expose it through `api/canvas/`. **Do not call `fetch` on a Canvas URL from a
component** — it would bypass the proxy, the auth header and error mapping. The extension API needs the same function:
usually `needsToken`, as for `downloadFile` and `uploadSubmissionFile`.

## Change the default accent color or the preset list

- Presets: `ACCENT_PRESETS` in `lib/accent.ts`. The **first** entry is the default (`DEFAULT_ACCENT`).
- Also change the default CSS variables `--accent-50 … --accent-950` in `src/index.css` to the same palette (the
  defaults render before any JavaScript runs). Easiest: run `accentVars('#yourhex')` and paste the 11 values.
- The default is "no override"; choosing the default preset in Settings clears the stored value.

## Change colors, fonts, spacing or other design tokens

Edit `@theme` in `src/index.css` (Tailwind 4 reads its theme from CSS), e.g. `--font-sans: 'Inter', system-ui, sans-serif;`
or `--radius-xl: 1rem;`. Anything defined there becomes available as utilities (`font-sans`, `rounded-xl`). The accent colors
are special: they read CSS variables so users can change them at run time (see [Settings and theme](subsystems/settings-and-theme.md)).

## Change how long data is cached

`STALE_MS` in `context/DataContext.tsx`. For one screen to always refresh, call `refetch()` on mount.

## Change the grade calculation

Edit `lib/grades.ts` only; the page just displays results. Rules live in `computeGrade` (weights/final/current),
`applyDrops` (drop rules), `classPercentile` and `classGradeEstimate` (the grade card's percentile and class track), `groupShares` (the categories' shares). With a token, the headline numbers come from
Canvas when it sends them, and the mismatch note on the grades page will tell you how far your maths diverges. In
extension mode the headline *is* `computeGrade`'s result (`extensionApi/readers.ts` fills `computed_current_score` /
`computed_final_score` with it when Canvas's own totals were not captured), so nothing on screen flags a mistake: rely
on `lib/grades.test.ts`.

## Add support for another file type in the viewer

All in `components/FileViewer/`:

1. `FileCategory` type and `getFileTypeCategory` in `fileTypes.ts` — map extensions/content types to a new category.
2. Write a viewer component taking `{ fileUrl, zoom }`, in a file of its own. `fileUrl` is a **local blob URL**: read it with `fetch(fileUrl)`.
   Render untrusted content safely (sanitize any HTML; never inject raw strings).
3. Add the category to `PREVIEWABLE` (`fileTypes.ts`), and a line to the switch at the bottom of `FileViewer.tsx`.
4. Make it fill its panel (`h-full`) and respond to `zoom`. If it has pages, give its scroll area
   `data-scroll-frame` and add an entry to `PAGE_SELECTOR` (`usePagination.ts`).
5. For a new code language, add it to `codeExts` and `getMonacoLanguage` (`fileTypes.ts`).
6. Message attachments choose their card icon (and whether they show as an image) separately: add the type to
   `attachmentKind` in `lib/messages.ts`.

Do **not** add anything that points the browser at a Canvas file URL (iframe, `<embed>`, anchor): it can trigger an
automatic download or be blocked from embedding. Read bytes through the API instead.

## Change viewer limits and defaults

| Want to change | Where (in `components/FileViewer/` unless said) |
|---|---|
| Zoom steps / range | `ZOOM_PRESETS` in `zoom.ts` (min/max derive from it) |
| Spreadsheet row / column cap | `MAX_SHEET_ROWS`, `MAX_SHEET_COLS` in `SheetTable.tsx` |
| PDF page width at 100% | `baseWidth` in `PdfViewer.tsx` |
| PDF worker patience / total timeout | `WORKER_OPEN_MS`, `PDF_TIMEOUT_MS` in `PdfViewer.tsx` |
| Office render timeout | `OFFICE_TIMEOUT_MS` in `officeRender.tsx` |
| Viewer size on screen | `OverlayPanel` in `components/Overlay.tsx` (`h-[90vh]`, `max-h-[90vh]`) and `max-w-6xl` in `Overlay` (shared with the full submission and the editor) |

## Persist a new user setting

Follow `ThemeContext`/`CourseFilterContext`: a context (or local state) with a `courseline.<name>` key, wrap
`localStorage` reads/writes in `try/catch`, and render correctly when storage is unavailable. If it must apply before
first paint, mirror it in the inline script in `index.html`.

## Add a settings section

In the tab's file in `pages/SettingsPage/` (`GeneralTab.tsx`, `AppearanceTab.tsx`, `CoursesTab.tsx`,
`SettingsAccount.tsx` for Notifications and Account, `ConnectionCards.tsx`), write a `function MySection()` returning a
`<Card title="...">` and add it to its tab's `cards` in `TABS` (`SettingsPage.tsx`), or add a tab there (its label is
passed through `t()`, so add it to the dictionaries). Add a line to `settingsIndex.ts` too, so **Search settings** finds
it; `settingsIndex.test.tsx` fails for a card without one. General is how Courseline behaves, Appearance how it looks, Courses
what it shows, Notifications what Canvas sends, Account the sign-in and the Canvas profile. A setting every new student
needs can also go in the first-run setup (`components/Welcome/Setup.tsx`). A section about the browser extension goes behind `!API_ONLY` (as the Browser extension card is), so the
API-token edition does not show it.

## Add or change a translatable string

Wrap user-visible text in `t('English text')` (`import { t } from '../i18n'`; use `{name}` placeholders and pass values as the
second argument, never string concatenation, so word order can differ). Then add the same English text as a key in
`i18n/es.ts` and `i18n/pt.ts` (the tests fail if the two dictionaries differ). Separate strings for singular and plural. A word that
needs two translations ("Done" as a tab and as a button) is `tc('Done', 'button')`, with the key `'Done|button'` in both. Error messages from `api/client.ts` and Canvas's own content are not
translated. Dates follow the app language through `lib/format.ts`; the 12/24-hour clock and first weekday follow the computer or the choice in Settings (`lib/systemClock.ts`), so pass any format with `hour` through `withClock()`.

To add a language: add it to `Language`, `LANGUAGES`, `dictionaries` and `LOCALES` in `i18n/index.ts` (and to the browser-language check in `detectLanguage`), and create its dictionary file.

## Show a date or time

A number with decimals shown to the student goes through `formatNumber` or `formatPercent` (`lib/format.ts`), which write a
comma in Spanish and Portuguese; never one that is sent, kept, exported or used in CSS or SVG.

Use the helpers in `lib/format.ts` (`formatDue`, `formatDay`, `formatAgo`) or, for Messages, `listTime` / `timeOf` in
`lib/messages.ts`. For a new format, pass `getLocale()` (the app language) and wrap the options in `withClock()` from
`lib/systemClock.ts` whenever they include `hour`:
`d.toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }))`. Without it, Chrome on a Mac
shows "3:06 PM" even when the computer uses the 24-hour clock. A calendar's first column is `weekStartDay(fallback)`.
The computer's settings are read once per page load, so a change in System Settings shows after a reload; a choice in
Settings → General → Date and time applies at once. Where each comes from:
[Dates, times and the computer's clock](subsystems/dates-and-clock.md). In tests, add the meta tag and call
`resetClock()` (see `lib/systemClock.test.ts`).

## Change the sidebar or header

`components/Sidebar.tsx` (links, the Messages unread badge, which reloads every 60 s while the tab is visible, the course list, and the
extension's sync status `ExtensionStatus`, full edition only), `components/Header.tsx` (user, log out; the theme toggle
is on the Settings page).

## Try the sign-in of courseline.app

`npm run hosted` starts the app (http://localhost:5197), the real `proxy/worker.js` (http://localhost:8799) and a fake
Canvas behind it. Sign in to `school.instructure.com` with the token `sam-token` or `ana-token`. The switches in the head
of `visual/hosted.mjs` take the Worker's key away, put the old Worker back, refuse the cookie, revoke the tokens or cut
the connection: `http://localhost:8799/__test?key=off`. Use Chrome or Firefox: they take a `Secure` cookie from
`http://localhost`, and Safari does not.

## Point the app at a different Canvas / change the proxy

With a token, the address comes from the sign-in form, and a saved sign-in (`courseline.credentials`) wins over `.env`:
log out and sign in again with the new address and a token from that Canvas. `VITE_CANVAS_BASE_URL` in `.env` only
pre-fills the form (with `VITE_CANVAS_API_TOKEN`, skips it) and is the dev proxy's target; restart `npm run dev` after
changing it. **With `VITE_USE_DEV_PROXY=true`, every Canvas request goes to `VITE_CANVAS_BASE_URL`, token included,
whatever address was typed at sign-in** (the sign-in form warns when they differ): turn the proxy off, or point it at the same Canvas, before signing in to a
test or mock Canvas. The proxy target is read in `vite.config.ts`; the proxy prefix `/canvas-proxy` is set in
`AuthContext.tsx`. In extension mode the address is saved in Settings → Account or the extension's popup (both go
through `applyCanvasAddress` in `extension/lib/canvasAddress.js`); changing it clears the old address's captured data.

## Change how Canvas HTML is cleaned

`sanitize()` in `components/HtmlContent.tsx`. Loosening it (allowing more iframes, scripts, styles) has direct security
consequences — see [Security model](security.md). Some content never goes through it: message bodies are plain text with
links (`linkify` in `lib/messages.ts`), spreadsheets are drawn as elements (`SheetTable`), and what the rich text box
produces is cleaned by `cleanEditorHtml()` in `lib/editorHtml.ts`.

## Change course colors

Automatic colors: `BASE` (12 curated colors) and `colorAt` (generated ones after those) in `lib/courseColor.ts`, handed
out by a course's position among all the student's courses (`buildCourseColors`), so no two share one. A color or icon
the student picks in Settings → Courses → Course order, names, colors and icons is saved in `courseline.course-styles`
(`context/CourseStyleContext.tsx`) and wins. Cards, the sidebar, the calendar and lists all read it through
`useCourseColors()` in `hooks/useCanvasData/courses.ts`. Canvas's own per-course colors (`/users/self/colors`) are not shown
as such: they are read only when the student brings Canvas's in, and written only while **Keep in step with Canvas** is
on (`pages/SettingsPage/CanvasSync.tsx`; `docs/subsystems/settings-and-theme.md`). The extension captures them as kind
`colors`, but no screen reads that.

## Update dependencies

`npm outdated`, then update one at a time and run `npm test` and `npm run build`, plus click through the affected screen.
Watch `pdfjs-dist` (its API changes between major versions; the legacy build path and the `?url` worker import are in
`components/FileViewer/PdfViewer.tsx`) and `xlsx` (installed from SheetJS's site, not npm — update by changing the tarball URL in
`package.json`).

## Build for production

`npm run build` → static files in `dist/`. **Do not publish this as-is**; read [Security model](security.md). The dev proxy
does not exist in a build, so file previews at CORS-restricted schools would need a real backend proxy. The edition
depends on the branch: `extension-edition` builds the full app, `main` (`edition.json` says `"apiOnly": true`) builds the API-token
edition, and `COURSELINE_EDITION=api` makes any build API-only. Two things only the dev server adds are missing from a
build: the computer's clock settings (`<meta name="courseline-clock">`, so the 12/24-hour clock is measured and the region decides the first weekday) and the dev
entries in the CSP's `connect-src` (`ws://localhost:*`, `ws://127.0.0.1:*`, `http://localhost:*`; see `src/lib/csp.ts`).

## Keep a feature out of the API-token edition

Anything that looks for, talks to or describes the browser extension goes behind `API_ONLY` from `src/edition.ts`, as
in `{!API_ONLY && <ExtensionStatus />}` (`Sidebar.tsx`; also `App.tsx`, `SettingsPage/ConnectionCards.tsx`, `LoginPage.tsx`,
`PullContext.tsx`). The build replaces the constant, so on `main` the code behind it is left out of the bundle.
`extensionInstalled()` in `src/extension/bridge.ts` already returns `false` there, so code that only runs once it is true
needs nothing more. Features that work with a token (Messages, the viewer, grades) need no guard. Test the API-only side
with the switch mocked (see "Add or change a test").

## Try the API-token edition locally

On `main`, `npm run dev` already is the API-token edition. On `extension-edition`, run `COURSELINE_EDITION=api npm run dev`, or `COURSELINE_EDITION=api npm run build && npm run preview`
(`vite.config.ts` reads the variable from the environment or from `.env`). Check that the sign-in page offers only the
token form, Settings → Account has no extension cards, the sidebar has no sync status, and the page has no
`<meta name="courseline-app">`, so an installed extension ignores it (after a build, `grep -c courseline-app
dist/index.html` prints `0`). Without the variable, the dev server on `extension-edition` is the full app again.

## Ship a change, and bring it to the full app (`extension-edition`)

`main` is the API-token edition and the trunk; `extension-edition` the full app, which follows it. They share all code
and docs and differ only in `edition.json` and in `extension/`, `e2e/` and the `e2e` script, which `main` does not have.

1. Work and commit on `main`. **Never edit `edition.json` on `main`**: as long as `main` leaves it alone, a merge never
   carries `main`'s `"apiOnly": true` into `extension-edition`.
2. On `main`: `npm run typecheck && npm test && npm run build`, then push. CI (`.github/workflows/ci.yml`: typecheck,
   test, build) runs on pushes to `main` and on pull requests, not on pushes to `extension-edition`.
3. When you want the full app up to date: `git checkout extension-edition && git merge main` (see
   [Branches and editions](branches-and-editions.md) for conflicts), run the three commands again (and `npm run e2e` if
   the change touches the screens the extension feeds), then `cat edition.json` must still print `{ "apiOnly": false }`.
4. Push `extension-edition` and switch back to `main`.

## Change what Sync now opens, or its pace

Full edition only. Pages per course: `COURSE_PAGES` (always) and `EXTRA_COURSE_PAGES` (with "everything") in
`src/extension/pullPlan.ts`; account pages, once per run: `ACCOUNT_PAGES`. Tabs the school hides are skipped through
`hiddenSections`, except the sections in `ALWAYS_TRIED` (Discussions), which some schools serve anyway; a section added
there needs a way to tell that its page really opened, as `listPage` does (a redirect lands on the course home and
`visited` still names the address asked for). Pace: `CONCURRENCY` (background tabs at once), `PAUSE_MS` (between pages) and `IDLE_MAX_MS` (longest
wait for a page to go quiet) in `extension/lib/pullRunner.js`; "quiet" itself is `IDLE_MS` in `extension/inject.js`.
Keep `TABS_AT_ONCE` in `pullPlan.ts` equal to `CONCURRENCY` (it feeds the time estimate). A change of pace or scope
changes what the design doc allows: update [Deviations from the design doc](security.md#deviations-from-the-design-doc) and [risk 8](security.md#risk-register), and
do not add scheduled or repeating sync. After changing anything under `extension/`, reload the extension in
`chrome://extensions`.
