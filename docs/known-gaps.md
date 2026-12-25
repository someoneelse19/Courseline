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

- Taking a quiz: with the same attempt open in two tabs or devices, saves at the same moment can still undo each other
  ([The end of a quiz](canvas-quirks.md#the-end-of-a-quiz)); each hand-in sends the answers given on its own page once more.
  A reload forgets what was still on its way: an answer Canvas had not taken by then is not sent again, and the page
  shows what Canvas has. Canvas's reason for refusing an answer is only in a tooltip,
  so not on a phone. When Canvas took a hand-in without answering, and does not say so when asked twice, the answers
  given since are marked as refused and the student is asked to correct them, until Canvas can be asked again (very rare).
  A quiz that closes is handed in at once when Canvas takes longer to say how much time is left than there is: up to that
  much too early, as after the close it would be refused.
  A tab in the background keeps the time on a computer (`lib/steadyTimer.ts`), but a phone stops a page it does not show:
  a quiz that closes while Courseline is in the background there is left to Canvas, with the answers saved so far.

## Limitations by design

- Quizzes and external tools are not shown inside Courseline (Canvas forbids framing them, see [Canvas quirks](canvas-quirks.md)): the Tools tab, the assignment page and module rows open them in a new tab (borderless). A classic quiz is the exception: with a token it is taken in Courseline itself (`pages/QuizTakePage/`), except one that needs LockDown Browser, shows one question at a time (Canvas's API refuses those) or has a kind of question Courseline does not know (hot spot, for one); a New Quiz has no student API and still opens in Canvas. Taking a quiz is unverified on the school's Canvas: starting an attempt there uses one of the student's real attempts. A real in-page frame would need the extension to remove `frame-ancestors` for Courseline, which waits on resuming extension work.
- Announcements and discussions are shown per course and per group: replies are shown (with a token; in extension
  mode "Open in Canvas" goes to them) and can be written, edited and deleted (one's own), liked where the topic allows
  it; a course's group discussion links to the student's group's copy, answered there. With a token a discussion can
  be started where the course allows it, and a topic Canvas lets the student change (`permissions.update` /
  `permissions.delete`, normally their own) edited or deleted. A list of discussions can be searched and sorted, over
  the topics loaded. Checkpoint progress counts the replies the student can see, so it is a guide; Canvas's own
  grading decides.
- The calendar shows due assignments, Canvas calendar events (the student's groups' too; undated ones apart) and To Do
  notes (events and notes with a token only), by day, week, month or year. Sign-up slots can be reserved and cancelled
  (for the student's group where the sheet books groups), personal events added, edited and deleted (all-day and
  repeating ones too; editing one event of a series changes only that one), and the .ics feed copied. Sign-up sheets
  that ask for a comment on booking are left to Canvas (its **Open in Canvas** link).
- Messages: search covers only the conversations loaded (the REST API has no message search); no submission-comments
  mailbox (not in the REST API). Forwarding (with `forwarded_message_ids`, which Canvas's API documentation leaves
  out), adding people (group conversations only), writing to a whole group, starring, archiving,
  marking unread and deleting work with a token only, and Starred and Archived are not offered in extension mode. In extension mode the extension reads the 50
  newest conversations of the inbox and of the sent folder (up to 100 threads). Opening a conversation does not mark it
  read in Canvas (`markConversationRead` does nothing there), recipients come only from captured class lists, and
  attachments open Canvas's Inbox instead of the in-app viewer (their file links are removed before saving).
- Settings → Notifications: notification preferences cover the email addresses and push, by category (immediately / daily / weekly / never), one column per channel. Muting one course's notifications goes through Canvas's internal GraphQL (no REST endpoint exists); reading it is verified on the school's Canvas, changing it is not. Pronouns are a free text field; Canvas refuses any not on the school's list, which students cannot read.
- Course search (account-search): Canvas Smart Search is a beta most schools leave off, so usually the word search answers; it matches the words as typed in titles and text (case and accents ignored; no stemming or typo tolerance), searches files by name only (not their contents), and skips modules, quizzes and group content.
- ePortfolios (account-search): only a link to Canvas's own list (Settings → Account → More in Canvas, shown even when the student has none); Courseline does not show or edit their pages (the student API has no way to write entries).
- The API-token edition (`main`) has no extension: no sign-in without a token, no Sync now, no captured data.
- A reload shows the last visit's copy of courses, work, grades, pages and the calendar at once (`lib/savedData.ts`), but still asks Canvas for all of it again. Messages, people and files have no copy.
- Accent colors are checked for contrast (4.5 for buttons, and for links on the page and on cards, `lib/accent.test.ts`; a link on a gray fill
  over the page is about 4.0), not for colorblind separation
  (the UI uses one accent, so this is moot, but status badges are color + text).
- All assignments and the Calendar read Canvas's planner with a token, which has no work without a due date: that is read
  from each course only when asked for (**Show work with no due date**, the Calendar's **Undated** card), so Pending does
  not count it until then.
- Pages, groups and mentions: **New page** shows in a course only when it already has a page students may edit (Canvas does
  not say otherwise). A token can only make a group of the whole school, so one inside a course is made in Canvas. Typing
  @ offers names in the plain reply box; the formatted editor keeps mentions already there but does not offer names.
- **By unit** on the Assignments tab is worked out from the student's own due dates: Canvas gives students no course pacing
  API, so a pace plan's own page is not shown.
- `Settings → Choose your courses`: a class that turns up after a selection was saved is ticked by itself
  (`components/NewCourses.tsx`, token mode). What counts as a class is `looksLikeClass` in `lib/communities.ts`; one it
  does not recognize (no start date, no section code in its name) shows under Communities and is ticked by hand.
- Module progress (modules-links, `components/ModuleProgress.tsx`): requirements, locks, prerequisites and "Mark as done" show on the Pages and Files tabs, and Previous / Next under assignments and discussions. A "must view" item opened from Courseline is marked viewed with `mark_read` (Canvas counts its own link only). Previous / Next is not shown on the Pages tab (a page is a section there, not a screen), and quizzes and external tools in the sequence open in Canvas. With the extension, requirements show only as far as the captured modules carry them; marking done and Previous / Next need a token.
- Spreadsheet previews cap at 2,000 rows and 200 columns per sheet. Formatting is read from .xlsx/.xlsm only (.xls,
  .ods and .csv show their values without it). Cell comments, icon sets, formula-based conditional rules and groups of
  shapes are not drawn; radar, bubble, stock, surface and the 2016 chart kinds (waterfall, histogram, map…) show a
  "can't be previewed" note in every Office format. Very large decks/documents render fully in the browser (memory).
- The computer's first weekday is read only by `npm run dev` on macOS; elsewhere the region decides. Safari and Firefox do
  not tell a page which clock the computer uses, so there the time zone and the region decide (see
  [Dates and the clock](subsystems/dates-and-clock.md)). Both can be set in Settings → General → Date and time.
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
  and a group made here is one of the whole school (students rarely may). In a group the student can start a discussion where Canvas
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
   need to be opened to fill which screen. Use `extension/TESTING.md`, then `Settings → Account → Everything
   captured` to see what each page really returned.
2. **The three Cloudflare Workers are deployed by hand.** A change to `proxy/`, `reports/` or `site/` `worker.js` is live
   only once it is deployed (the Cloudflare dashboard, or `npx wrangler deploy` in that folder).
   The proxy has a secret besides, `TOKEN_KEY` (32 random bytes in base64: `openssl rand -base64 32`), set in the dashboard
   as an encrypted variable; without it courseline.app keeps the token in the browser. A new Canvas call has to be on the
   proxy's list, and the proxy deployed, before the app that makes it ([The API client](subsystems/api-client.md)).
   courseline.app goes through Cloudflare since Dec 20, 2026 (its A records are proxied). GitHub Pages renews its own
   certificate for the domain (the current one ends Mar 18, 2027) and may fail to behind a proxy. The zone's encryption
   mode is automatic: if it has moved to "Full (strict)" by then, an expired certificate shows a 526 error. The way out is
   the mode "Full", or the A records on "DNS only" until GitHub has renewed.
   The proxy's host check (`isCanvasHost`) went live on Dec 20, 2026. A Canvas that a school runs on its own servers does
   not work through it.
3. **Decide the sanctioned-access question** below, in parallel, with a person at the school.
4. **Before sharing the extension with anyone:** risks 1 and 2 in the [risk register](security.md#risk-register) (token in the browser, and any
   script on the app's page can use the bridge), and the unencrypted store (4).
5. **Send a message, with an attachment, and open Messages through the extension on a real Canvas.** Both have unit
   tests only (`extension/background.test.js`, `inject.test.js`, `lib/message.test.js`). `e2e/mock-canvas.mjs` has
   no Settings page (where the form token comes from) and takes no messages, and `npm run e2e` never opens Messages.
   Check that the Settings page carries `authenticity_token`, that attachments land in "conversation attachments",
   and that the sent message shows in the thread at once.

### Check by hand (the owner, on their own machine)

Built Dec 16–17, 2026 and unit-tested, but never used the way a person uses them.

- **Two-finger trackpad swipes in Messages, in Chrome on the Mac.** The reported bug was Chrome's back/forward gesture
  winning, and still both moved after the first fix (Dec 17). The fix claims the swipe from its first sideways wheel
  event, holds a first event that goes neither way (0, 0) instead of letting Chrome have the gesture, never starts a
  swipe from an event Chrome no longer lets the page cancel, and while a swipeable list or thread is on screen sets
  `overscroll-behavior-x: none` on the page (`holdBrowserSwipe` in `hooks/useSwipe.ts`). Generated wheel
  events never start Chrome's own gesture, so only a real trackpad shows it. Try a row (both directions, short and
  long), a thread (your own bubbles show the times; swiping someone else's answers it) and an announcement's replies.
  Its distances and speed are fixed in `TRACKPAD` (`lib/swipeSettings.ts`), as the owner set them (Dec 23, 2026). If Chrome still goes back, check that the gesture's first event reaches the listener: `passive: false`, on an
  element under the pointer.
- **Swiping weeks in the desktop calendar, in Chrome on the Mac** (Dec 24, 2026). Two fingers sideways anywhere over the
  calendar go to the week before or after. The first version still let Chrome go back a page now and then: only the
  week's grid cancelled its wheel events, so with the pointer over the header, the calendars list or the gaps Chrome had
  the gesture, and `overscroll-behavior-x: none` alone did not always stop it. Now every sideways gesture on the page is
  cancelled from its first event while the week (or a Messages list or thread) is shown (`guardWheel` in
  `hooks/useSwipe.ts`). Generated wheel events never start Chrome's own gesture, so only a real trackpad shows that it is
  gone; checked in headless Chrome that every such event is cancelled, and up-down scrolling is not. Since then it also
  holds while the week loads, after an error, over a text field and for a swipe begun in the glide of a scroll; and a
  scroll begun in the glide of a swipe is no longer held up. Try those by hand: swipe a week, then at once scroll the
  hours, and the reverse. Not covered: the moment before the calendar's own code has loaded (a first visit), and a
  gesture over an embedded frame, whose events the page does not get. If Chrome still goes back, read
  `document.documentElement.style.overscrollBehaviorX` in the console: empty means nothing was holding it.
- **Touch swipes on a phone or tablet** (Pointer Events with `touch-pan-y`). The Messages rows' springs and thresholds
  (`SWIPE` in `lib/swipeMotion.ts`) were checked with generated touches in Chrome only; how they feel, and the frame
  rate in a long list, need a real phone. On an iPhone also check what Chrome cannot show: a swipe that drifts up or
  down does not turn into a scroll, a slow one does not lift the link out, and the keyboard opens after a swipe to
  reply.
- **Dragging sections on the Pages tab**, with a mouse and on touch, including the scrolling at the window's edges.
- **Settings → General → Sidebar:** hide and show entries, reload, and check that Dashboard, Messages and the course
  list cannot be hidden.

### Try on the school's Canvas

Built, not yet seen working there. Use Claude in Chrome on `http://localhost:5173` with the owner's token; Canvas's own
site is not signed in in that Chrome and is not signed into on the owner's behalf. Reading is fine; anything that
changes the account, a message or a quiz attempt needs the owner's yes first.

| Item | What to check | Why it is still open |
|---|---|---|
| Taking a classic quiz (`pages/QuizTakePage/`) | One attempt, ideally on a practice quiz or ungraded survey: `validation_token` on the open attempt (resuming needs it), the time left and the hand-in when it runs out, a file-upload question, the results on the assignment page afterwards | Starting an attempt uses one of the student's real attempts. Clicked through only on the fake Canvas (`npm run visual -- --serve`, `/courses/1/quizzes/70/take`). What happens when the time is up rests on Canvas's published code, not on a real quiz ([The end of a quiz](canvas-quirks.md#the-end-of-a-quiz)) |
| Recent history | Settings → Account → Recent history against Canvas's own Recent History page | Canvas's site is not signed in; Courseline read back to Nov 26 (54 entries, 26 rows) |
| Changing a notification setting | One frequency, on email and on push, then seen in Canvas | Changes the real account |
| Muting one course's notifications | Flip one course, then flip it back | Reading works (all five courses "On"); writing not tried |
| Swipe actions in Messages | Mark read / unread, star, archive and delete, once each, on a conversation the owner picks | Changes real messages |
| QR code for the Canvas app | Make one | Creates a real sign-in code |
| Adding and removing an email address or phone | Add one, confirm it in Canvas, remove it | Canvas writes to the address; the list itself reads right |
| Deleting an access token | Delete one nobody uses | Cannot be undone; the list, and which one is marked as Courseline's, are right |
| Media (recorded) comments | Play one on an assignment that has one | None found yet |

Seen working there on Dec 20, 2026: All assignments from the planner (43 dated assignments, the same dates, statuses and
scores as the five courses' own lists); the time zone, the signature and the automatic reply saved and read back; the
access token list; a page made and deleted in a group; a discussion, a reply with an @mention (Canvas kept it as one) and
both deleted; **By unit**. This school refuses a new group made with a token (403), so New group
says so. Its one classic quiz is closed with its attempt used, so taking a quiz is still untried.

Seen working there on Dec 17, 2026: "Missing · closed" on All assignments (two past-due report submissions; a missing
peer review still open shows plain "Missing"). Not testable at this school: an outcome's past results (no course uses
outcomes), the course catalogue and the offline ePub copy (not offered); the help links correctly show the fallback
"Help in Canvas".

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
  spreadsheet served by its fake Canvas. Then run the check in CI too (`.github/workflows/ci.yml` would need headless
  Chrome); today it runs only by hand.
- Annotating a document, and recording audio or video, for a submission: both still link to Canvas. Try what the
  school's Canvas offers for them first.
- Canvas's server-side `bucket` filter for assignments (the TODO in `api/canvas/assignments.ts`).
- The token on courseline.app is out of the scripts' reach, but still typed by hand and still usable from the page while it
  is open. Canvas OAuth2 would end the first (see the [open decisions](security.md#open-decisions-the-owners)).
- A tab still running the app from before the session cookie, when it logs out, leaves the cookie behind, unless a tab with
  the new app is open, which then ends it. Without its
  number, which is gone, it opens nothing; it is deleted the day after the next sign-in, when that one's is set anew.
- "Courseline is busy in another tab" can also show with one tab: signing in within seconds of logging out on a very slow
  connection waits for that log out. Trying again works.
- A course's address pasted as the Canvas address is kept whole, which breaks the "Open in Canvas" links.
- Try the hosted sign-in on a real iPhone and in Safari: whether the cookie lasts longer than 7 days, and that it is
  accepted at all ([Authentication](subsystems/auth.md#the-session-on-the-hosted-proxy)).
- Adopt TanStack Query in place of `DataContext`.
