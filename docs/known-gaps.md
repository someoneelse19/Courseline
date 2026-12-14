# Known gaps and ideas

## Things to be aware of

1. **Other schools' Canvas installs can differ.** The app is developed and used against one school's Canvas. Submissions
   follow Canvas's documented upload flow, but a different school may differ. Likely failure modes, in order: (a) the
   file-storage host refuses a browser upload (CORS), where the app says so and points to "Submit in Canvas"; (b) the
   confirmation step answers in a shape `uploadFile` does not recognise, where the app says "Canvas did not confirm the
   upload". Try a throwaway assignment on a new school.
2. **The file viewer has few saved automated tests (`SheetTable.test.tsx`, `lib/xlsxStyles.test.ts` and `lib/xlsxConditional.test.ts` for spreadsheets, `lib/officeChart/officeChart.test.ts`, `lib/docxCharts.test.ts` and `lib/pptxCharts.test.ts` for charts, `lib/pptxPrepare.test.ts` for PowerPoint, `lib/docxPrepare.test.ts` for Word, `lib/officePictures.test.ts` for pictures), and nothing checks how screens look.** `App.test.tsx` renders every
   screen but Messages in a simulated browser, but not pixels. Both were verified in a real browser during development with
   throwaway scripts (a fake Canvas, Chrome driven over the DevTools protocol, and before/after screenshot comparison
   for the Tailwind 4 migration). `e2e/` is that for the extension and the
   screens it feeds (a real Chrome, a mock Canvas); the file viewer and pixel comparisons are still not covered.
   **Not drawn in Office previews:** WMF pictures and EMF+ commands; arcs and formula points in custom shapes; the
   library's own text in SmartArt; vertical text other than East Asian; shape types pptx-preview does not know, apart from
   bent connectors, braces and brackets. Space inside borders set directly on a Word paragraph (not by its style) is
   ignored. A missing font is replaced by a similar one, so lines can break elsewhere.
3. **The grade engine** matches Canvas on the cases tested (weights, drops, excused, extra credit) but has not been
   compared with a wide range of real gradebooks. Canvas's own totals remain the headline for that reason.

4. **Values the extension does not check yet** (`extension-edition` only; see `valueChecks.ts` for what it does check):
   - *Assignments that disappeared, and values that became empty:* an assignment no longer on the Grades page, or a
     field Canvas cleared, keeps its older captured value. Dropping it would be wrong too often with grading periods
     (each period's page lists only its own assignments).
   - *Hidden totals:* no ENV or page signal that the instructor hid the total has been verified, so a hidden total is not
     detected; the grade shown is then an estimate, and labelled as one.
   - *Grading-period weights:* a course that weights its grading periods is worked out without those weights.
   - *ENV `due_at` vs `effective_due_dates`:* whether the Grades page's `due_at` already includes the student's own
     override is not verified; `extension/TESTING.md` has a manual check.
   - *Class median rounding:* the Grades page shows statistics with two decimals, so a median can differ slightly from
     the token version's. Inherent.
   - *Course names:* the card's `originalName` is used; whether the API returns the nickname instead is unclear.
   - *Numbers like "1,300" in class statistics* are read as thousands (the page writes them that way); a misread
     factor is caught by the scale check only when the assignment's points are known.
   - *Posted dates:* an undated assignment with no planner item has no `created_at` in extension mode; announcement
     dates from GraphQL use `postedAt`, else `createdAt` (which one Canvas fills is not verified).

## Limitations by design

- Quizzes and external tools are not shown inside Courseline (Canvas forbids framing them, see [Canvas quirks](canvas-quirks.md)): the Tools tab, the assignment page and module rows open them in a new tab (borderless). A real in-page frame would need the extension to remove `frame-ancestors` for Courseline, which waits on resuming extension work. Announcements and discussions are shown per course: replies are shown (with a token; in extension mode
  "Open in Canvas" goes to them) and can be written, but not edited or deleted; group discussions are answered in Canvas. The calendar shows assignment due dates only, not Canvas calendar events.
- Messages: no archiving, starring, deleting or searching conversations. In extension mode the extension reads the 50
  newest conversations of the inbox and of the sent folder (up to 100 threads). Opening a conversation does not mark it
  read in Canvas (`markConversationRead` does nothing there), recipients come only from captured class lists, and
  attachments open Canvas's Inbox instead of the in-app viewer (their file links are removed before saving).
- The API-token edition (`main`) has no extension: no sign-in without a token, no Sync now, no captured data.
- Cache is in memory only: a page reload refetches everything.
- Accent presets are only checked for white-text contrast, not colorblind separation (the UI uses one accent, so this
  is moot, but status badges are color + text).
- `AssignmentsPage` ("All assignments") and `CalendarPage` fan out one request per visible course; with many courses the Planner API would be cheaper (one call, server-side aggregation).
- `Settings → Choose your courses`: courses added later stay hidden once any selection is saved.
- Spreadsheet previews cap at 2,000 rows and 200 columns per sheet. Formatting is read from .xlsx/.xlsm only (.xls,
  .ods and .csv show their values without it). Cell comments, icon sets, formula-based conditional rules and groups of
  shapes are not drawn; radar, bubble, stock, surface and the 2016 chart kinds (waterfall, histogram, map…) show a
  "can't be previewed" note in every Office format. Very large decks/documents render fully in the browser (memory).
- The computer's 12/24-hour clock and first weekday are read only by `npm run dev` on macOS; anywhere else, times and
  calendar weeks follow the browser's region.
- Three languages: English, Spanish and Brazilian Portuguese (`src/i18n/`), chosen in Settings or taken from the
  browser. A string missing from `es.ts` or `pt.ts` shows in English, and Canvas content stays in the language it was
  written in.
- Monaco and PDF.js worker assets: Monaco comes from a CDN, so the code viewer needs internet.

## Pending

Work that is decided but not done.

1. **Try the extension against a real school's Canvas, and write down what differs from the mock.** *Partly done:*
   tried on one school (Oct 30, 2026); what differed is in [Canvas quirks](canvas-quirks.md) (the *(extension mode)* rows) and was
   added to the mock (restricted course 4). Still to do: a second school, and the points below. The end-to-end
   test covers the extension, the app and the whole sync loop in a real Chrome, but the Canvas it talks to is
   `e2e/mock-canvas.mjs`. Things only the real Canvas can show: pages that load part of their data only when the tab
   is visible (background tabs may load less), GraphQL operations that carry data the mock does not, and which pages
   need to be opened to fill which screen. Use `extension/TESTING.md`, then `Settings → Connection → Everything
   captured` to see what each page really returned.
2. **Check the Content-Security-Policy against the PDF viewer and the code viewer** (Monaco). The login page, dashboard,
   settings and every screen the e2e opens run under it with no violations, but files cannot be opened in extension
   mode, so the viewers were not exercised. `src/lib/csp.ts` says what to loosen if either breaks.
3. **Decide the sanctioned-access question** below, in parallel, with a person at the school.
4. **Before sharing with anyone:** risks 1 and 2 in the [risk register](security.md#risk-register) (token in the browser, and any
   script on the app's page can use the bridge), and the unencrypted store (4).
5. **Send a message, with an attachment, and open Messages through the extension on a real Canvas.** Both have unit
   tests only (`extension/background.test.js`, `inject.test.js`, `lib/message.test.js`). `e2e/mock-canvas.mjs` has
   no Settings page (where the form token comes from) and takes no messages, and `npm run e2e` never opens Messages.
   Check that the Settings page carries `authenticity_token`, that attachments land in "conversation attachments",
   and that the sent message shows in the thread at once.

### Sanctioned access options (to research, not decided)

The extension works from the student's side without anyone's approval. If a school wants more, the routes Instructure
and the school would have to agree to are below. Confirm each with the school's Canvas administrator or Instructure
before relying on it; this list is from general knowledge of Canvas, not from a conversation with either.

| Route | What it needs | What it would give |
|---|---|---|
| A developer key with OAuth2 | The school's Canvas administrator creates the key and approves the app | Per-student sign-in, no personal tokens, revocable; the app still needs a backend for the client secret |
| An LTI 1.3 tool installed in the school's Canvas | The school installs it | Launches from inside Canvas with course context; limited data unless extra services are enabled |
| A school-issued or institution-approved token | The school's policy | Same as personal tokens, with the school's knowledge |
| Instructure's partner or data programs | An agreement with Instructure | Depends on the program |

## Reasonable next steps

- Run a submission against a real Canvas and fix whatever differs (see [Things to be aware of](#things-to-be-aware-of)).
- Add Playwright tests with a saved fake-Canvas fixture for the screens and the file viewer.
- Move the token behind a tiny backend (or OAuth2) so the app can be shared.
- Planner API to replace the per-course fan-out in "All assignments" and the calendar; editing your own replies, quizzes, and calendar events in the calendar.
- Persist the query cache (so reloads are instant) or adopt TanStack Query.
