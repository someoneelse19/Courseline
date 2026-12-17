# Known gaps and ideas

## Things to be aware of

1. **Other schools' Canvas installs can differ.** The app is developed and used against one school's Canvas. Submissions
   follow Canvas's documented upload flow, but a different school may differ. Likely failure modes, in order: (a) the
   file-storage host refuses a browser upload (CORS), where the app says so and points to "Submit in Canvas"; (b) the
   confirmation step answers in a shape `uploadFile` does not recognise, where the app says "Canvas did not confirm the
   upload". Try a throwaway assignment on a new school.
2. **The file viewer has few saved automated tests (`SheetTable.test.tsx`, `lib/xlsxStyles/xlsxStyles.test.ts` and `lib/xlsxConditional.test.ts` for spreadsheets, `lib/officeChart/officeChart.test.ts`, `lib/docxCharts.test.ts` and `lib/pptxCharts.test.ts` for charts, `lib/pptxPrepare.test.ts` for PowerPoint, `lib/docxPrepare.test.ts` for Word, `lib/officePictures.test.ts` for pictures), and nothing checks how screens look.** `App.test.tsx` renders every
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
   Weighted grading periods (the all-periods total) are inferred from the periods' weights and checked against
   Canvas's total, since the API does not say whether a period set is weighted; the class percentile and class figures
   ignore period weights.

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

- Quizzes and external tools are not shown inside Courseline (Canvas forbids framing them, see [Canvas quirks](canvas-quirks.md)): the Tools tab, the assignment page and module rows open them in a new tab (borderless). A classic quiz is the exception: with a token it is taken in Courseline itself (`pages/QuizTakePage/`), except one that needs LockDown Browser or has a kind of question Courseline does not know (hot spot, for one); a New Quiz has no student API and still opens in Canvas. Taking a quiz is unverified on the school's Canvas: starting an attempt there uses one of the student's real attempts. A real in-page frame would need the extension to remove `frame-ancestors` for Courseline, which waits on resuming extension work.
- Announcements and discussions are shown per course and per group: replies are shown (with a token; in extension
  mode "Open in Canvas" goes to them) and can be written, edited and deleted (one's own), liked where the topic allows
  it; a course's group discussion links to the student's group's copy, answered there. With a token a discussion can
  be started where the course allows it, and a topic Canvas lets the student change (`permissions.update` /
  `permissions.delete`, normally their own) edited or deleted. A list of discussions can be searched and sorted, over
  the topics loaded. Checkpoint progress counts the replies the student can see, so it is a guide; Canvas's own
  grading decides.
- The calendar shows due assignments, Canvas calendar events (the student's groups' too; undated ones apart) and To Do
  notes (events and notes with a token only), by month, week or agenda. Sign-up slots can be reserved and cancelled
  (for the student's group where the sheet books groups), personal events added, edited and deleted (all-day and
  repeating ones too; editing one event of a series changes only that one), and the .ics feed copied. Sign-up sheets
  that ask for a comment on booking are left to Canvas (its **Open in Canvas** link).
- Messages: search covers only the conversations loaded (the REST API has no message search); no submission-comments
  mailbox (not in the REST API). Forwarding (with `forwarded_message_ids`, which Canvas's API documentation leaves
  out), adding people (group conversations only), mark all as read, writing to a whole group, starring, archiving,
  marking unread and deleting work with a token only, and Starred and Archived are not offered in extension mode. In extension mode the extension reads the 50
  newest conversations of the inbox and of the sent folder (up to 100 threads). Opening a conversation does not mark it
  read in Canvas (`markConversationRead` does nothing there), recipients come only from captured class lists, and
  attachments open Canvas's Inbox instead of the in-app viewer (their file links are removed before saving).
- Settings → Canvas account: notification preferences cover the email addresses and push, by category (immediately / daily / weekly / never), one column per channel. Muting one course's notifications goes through Canvas's internal GraphQL (no REST endpoint exists); reading it is verified on the school's Canvas, changing it is not. Pronouns are a free text field; Canvas refuses any not on the school's list, which students cannot read.
- Course search (account-search): Canvas Smart Search is a beta most schools leave off, so usually the word search answers; it matches the words as typed in titles and text (case and accents ignored; no stemming or typo tolerance), searches files by name only (not their contents), and skips modules, quizzes and group content.
- ePortfolios (account-search): only a link to Canvas's own list (Settings → Canvas account → More in Canvas, shown even when the student has none); Courseline does not show or edit their pages (the student API has no way to write entries).
- The API-token edition (`main`) has no extension: no sign-in without a token, no Sync now, no captured data.
- Cache is in memory only: a page reload refetches everything.
- Accent presets are only checked for white-text contrast, not colorblind separation (the UI uses one accent, so this
  is moot, but status badges are color + text).
- `AssignmentsPage` ("All assignments") and `CalendarPage` fan out one request per visible course; with many courses the Planner API would be cheaper (one call, server-side aggregation).
- `Settings → Choose your courses`: courses added later stay hidden once any selection is saved.
- Module progress (modules-links, `components/ModuleProgress.tsx`): requirements, locks, prerequisites and "Mark as done" show on the Pages and Files tabs, and Previous / Next under assignments and discussions. A "must view" item opened from Courseline is marked viewed with `mark_read` (Canvas counts its own link only). Previous / Next is not shown on the Pages tab (a page is a section there, not a screen), and quizzes and external tools in the sequence open in Canvas. With the extension, requirements show only as far as the captured modules carry them; marking done and Previous / Next need a token.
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
- Course tabs (course-tabs): the Syllabus tab shows only the teacher's syllabus text, not Canvas's generated course summary
  of dates (the Assignments tab and calendar have those). Outcomes show the student's rollup, and on demand its past results
  (`getOutcomeHistory`, unverified on the school's Canvas; where Canvas refuses them the row says so); conferences show no recordings (a finished one opens Canvas's conferences page). Canvas menu entries with no
  Courseline screen (rubrics, badges, course analytics, anything new) are only "Open in Canvas" cards under "More from
  Canvas" on the Tools tab.
- Courses and groups (token mode only): a self sign-up group can be joined, switched to or left, and a group that
  takes requests asked to join (`join_level`; unverified on the school's Canvas); a teacher's groups cannot be left,
  and no group can be created here (students rarely may). In a group the student can start a discussion where Canvas
  lets them, upload files, edit the pages members may edit and write to the whole group; no group conferences or
  collaborations. A group's posts are answered on the post's page.
  The People tab's profile card shows a title and bio only where the school lets students read other people's
  profiles. My files takes uploads, new folders, renames, moves and deletes, and shows the storage used (unverified on the
  school's Canvas); the People tab's Groups view
  lists groups by name, not under their group sets (categories are not read).

- Assignment page *(gaps/assignments)*: graded discussions link to their topic in Courseline; peer reviews assigned to
  the student are listed and done on Courseline's review page (unverified on the school's Canvas); classic quiz results show question by question (New
  Quizzes have no student API); late penalty and attempts used of allowed show, and the form is replaced when none are
  left; a website URL can be submitted; files Canvas can preview link to their feedback annotations (DocViewer, in
  Canvas); an attempt switcher shows each earlier attempt (`useSubmissionHistory`, `submittedAttempts`). The Feedback reply takes one optional file
  (`uploadSubmissionCommentFile`); received comment files show as cards, and a media comment (`media_comment`) can be
  played here (`components/MediaComment.tsx`, best effort and unverified on the school's Canvas: Canvas's media download
  is loaded like any video, without the token, so it plays only where the browser is signed in to Canvas and its media
  service allows it; otherwise it says so) and opened in Canvas, "Open the recording in Canvas". Each
  handed-in file (and a text entry) shows its similarity score from `turnitin_data` / `vericite_data`
  (`similarityReports`: score %, colored by Canvas's band, or pending / failed, and the report link when Canvas gives
  one; nothing when the course has no plagiarism tool). The rubric takes a self-assessment where the teacher
  allows one (`assessWithRubric`, `self_assessment`; unverified on the school's Canvas).
- Letter grades *(grades)*: in a letters-only course the submission and feedback cards (`AssignmentFeedback.tsx`, on
  the assignment page and under a Grades row) and the Claude connector still show points; Canvas may withhold them
  there anyway. Course-group shares ("X% of the grade") still show. Where Canvas sends only letters, what-ifs and the
  ring's fill use each letter's range (an estimate). A course whose standard students may not read gets no scheme:
  Canvas's own letters still show, but no what-if letters (and in a letters-only course no what-if). Points-based
  schemes are read as shares of the points, as the API gives them; only checked against the API's documentation.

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
- Add the file viewer to the visual check (`npm run visual`, which covers the main screens): a PDF, a Word file and a
  spreadsheet served by its fake Canvas.
- Move the token behind a tiny backend (or OAuth2) so the app can be shared (see the
  [open decisions](security.md#open-decisions-the-owners)).
- The Planner API (`/planner/items`, which To do already reads) instead of the per-course fan-out in "All assignments" and
  the calendar.
- Persist the query cache (so reloads are instant) or adopt TanStack Query.
