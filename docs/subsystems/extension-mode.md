# Extension mode

On the `extension-edition` branch only, and paused since Nov 19, 2026 (see [Branches and editions](../branches-and-editions.md)).

## Setting it up, and what it shows

Canvas is making access tokens harder to get, so Courseline can also work from the browser extension in `extension/`.
It works in Chrome, Arc, Edge, Brave and other Chromium browsers.

1. Open `chrome://extensions` (in Arc: the same address), turn on **Developer mode**, choose **Load unpacked**, and
   pick the `extension/` folder of this project (on the `extension-edition` branch). Reload Courseline if it was already open.
2. Start the app (`npm run dev`) and open <http://localhost:5173>.
3. On the login page, type your Canvas address and press **Connect and load my courses**. A panel at the bottom right
   shows your Canvas pages loading, a few at a time, in background tabs; you are signed in as soon as data arrives.
4. **Settings → Account** has the whole setup: the extension, your Canvas address, Sync now, pulling any single page,
   and everything that was captured. The sidebar's **Extension** item, under your courses, says how current the data is
   and has Sync now and a refresh for each kind of data.

What it can and cannot do: it shows courses, assignments, grades (Canvas's own total when its Grades page shows one for the
whole course, that is in a course without grading periods or with "All grading periods" chosen, and no newer score has
been seen since; otherwise worked out from the scores it saw and marked as an estimate), units, pages,
announcements, discussions, the syllabus, your communities' news (the Communities screen's Sync button) and class
lists (**Load everyone** on a People tab reads the whole list). Some of that Canvas builds into the page instead of loading it (the Grades
page, the course home page, the syllabus), and the extension reads it from the page too. **Messages** work too: when you open
Messages in Courseline, the extension reads your inbox, your sent folder and their threads from a Canvas tab it opens in
the background (read-only, nothing is marked read, at most every two minutes; visiting Canvas's own Inbox adds to it),
and when you press Send it sends the message, with any attachments, from such a tab too (only after your click, only to
your Canvas). Opening files, submitting work and
replying to assignment feedback need a token (those buttons say so and send you to Canvas). **If your school hides a course tab
in Canvas** (some courses only show Home, Announcements, Grades and People), no Canvas page ever loads that data, so the
extension cannot see it: Courseline says it is not in this course's Canvas menu there, and a token shows it. The Grades page still gives
those courses their assignments and grade, and Sync now (not "Essentials only") opens each assignment's own page, which
still opens there, for its title, instructions, points and rubric; due dates still come from the Grades page. Discussions
is tried even when it is not in the menu (some schools serve it anyway). Units, Pages, Files, Syllabus and Quizzes of
such a course stay out of reach without a token. A value from Canvas that cannot be right (a date with no time zone,
a number it cannot read, class statistics that do not add up) is left out rather than shown, and listed under the
sidebar's **Extension** item with what to do. It only reads what your own Canvas pages load, only from the address you saved, and keeps
it on your computer. Read the security notes in [the security model](../security.md) before
sharing it with anyone.

## The app side

Full app only: in the API-token edition `extensionInstalled()` is always false, so none of this runs. With no saved token and the extension installed (it sets `data-courselineExtension` on
`<html>`), `AuthContext` loads a snapshot through `src/extension/bridge.ts` and builds the API from it with
`src/extension/extensionApi/` (`createExtensionApi` returns the same `CanvasApi` type as `createCanvasApi`, so pages
do not change). Differences: ids are normalised to numbers; the course total is Canvas's own when the course record
carried it or the Grades page showed it (`canvas_total`, read from the "Total" row when it is a percentage, for the
whole course: no grading period chosen, or "All grading periods" (`grading_period_id` `"0"`); and only when that
Grades page capture is at least as new as every capture carrying a score for the course (`newestScoreAt`: the
submissions list, a submission, gradebook groups, an assignment list or detail that embed a submission, any Grades
page), since a newer score makes its total stale; `extension-edition` only), otherwise worked out by `lib/grades.ts` from captured scores and marked
`estimated: true` on the enrollment, and whether groups are weighted falls back to the Grades page's
`ENV.group_weighting_scheme` (`"percent"`) when the course record does not say; lists for courses that were never visited are empty, not an
error; submitting work, comments, marking a unit item read, and reading or downloading a file reject with "needs a Canvas access token" (a file opens in Canvas in a new tab instead of the viewer, `FileViewerContext`); messages are sent through the extension (see [Messages in extension mode](#messages)), and marking a conversation read does nothing (Canvas keeps its own read state). A
section missing from Canvas's course menu (`hiddenSections`: assignments, modules, pages, files, syllabus, announcements,
discussions, quizzes, people) rejects with a `CanvasApiError` of kind `hidden` ("… is not in this course's Canvas menu")
when nothing was captured for it, because no Canvas page will ever load it; only a token (the API ignores the course
menu) can show it. The menu alone cannot tell "the school hides it" from "the course does not use it" (Canvas leaves
empty tabs out too), so the message says both, and `ErrorMessage` shows kind `hidden` as a neutral note, not an error.
Files: a hidden Files area returns `null` (as the API does); a Files tab in the menu that was never opened rejects
`not_found`, and the Files screen then still lists the files in units with a "not synced yet" note. Files come from the
API list or the `folderContents` listings, units from the API or the `modulesPage` capture (`modulesFromPage`; a wiki
page item's slug is found from the captured pages by page id). Upcoming work uses the API's window (due within the next week). To read like the API: courses are listed by name,
files newest first, and pages with the front page first, then in the order the front page links them (a course
index usually lists its sections in unit order). A Discussions or Announcements page that was opened but loaded no
topics means the course has none (Canvas sends no list when it is empty). "Opened" is a `listPage` capture for that
list (the landed page really was it), or, only when the course menu shows that tab, a `visited` entry for its address:
`visited` keeps the address asked for even after a redirect, so on its own it cannot tell an opened page from one that
landed on the course home. A redirected Discussions page in a course whose menu leaves it out keeps the hidden note;
one that opened reads "No discussions.", and both stay put as long as the captures do (90 days), not the day `visited`
lasts. Topics opened on their own come from the
`GetDiscussionQuery` GraphQL capture (course found from the author's link). Unit item titles leave out Canvas's
screen-reader text, and an item linked straight to another site keeps that address as its `external_url`. An assignment's posted date and Canvas's missing / late
flags also come from captured planner items when nothing better was captured. The Modules page is read again on the
page's load event and just before the page reports it has gone quiet, because Canvas draws module items late. Your name comes from `currentUser`; course names and code
from the dashboard card (`originalName`, `courseCode`). The term name comes from a term object first (the course record,
the `userCourses` list, then the `GetUserCourses` GraphQL list) and the card's `term` text last, because the card can
label the term differently from its name (`extension-edition` only). In the Grades page's data a submission has
fewer fields than the API's, so it updates field by field; the row's pills add `missing` / `late`; each assignment counts
in one group only (the one its newest capture puts it in); and `never_drop` ids are compared as numbers (`toModel`). Assignments, groups and
scores also come from the Grades page's own data (`gradesPageGroups` turns a `gradesPage` capture into
`assignment_groups`), so a course whose Assignments tab is hidden still has its gradebook and grade. Each assignment's
own page (`assignmentPage`, `extension-edition` only) adds what the lists lack: in the lists (`groupsOf`, through `fillFromPage`) it
only fills empty fields (title, points, instructions, rubric, link), so a Grades row with no name gets the page's title
instead of "Assignment {id}"; an assignment only its page knows is listed too (due date from planner items, outside
every group, so never in the grade). On the assignment screen (`getAssignment`) the page's instructions and rubric win
over the API's detail when nothing else has them, when no API detail was captured, or when the page was read after it;
its title, points and link only fill gaps; it never carries dates, so the due date from the Grades page's ENV or the
API stays. When no captured source has a `description` key at all, the assignment carries `instructions_unknown: true`
and the screen says "Instructions have not been synced yet…" instead of "No instructions provided." (which stays for a
source that said there are none, such as an empty instructions element). Assignment pages count as assignments data in
the freshness chips, and `listPage` as announcements data. **Values that do not add up** (`extension-edition` only, `valueChecks.ts`):
every date is normalised to UTC "Z" as it is read (Grades page ENV and GraphQL write an offset, "+01:00", which sorts
wrong against the API's "Z" strings): due, unlock, lock and created dates, announcement posted dates, and message
dates; a date with no time zone, a date-only or localized text, or a year outside 2000-2100 is dropped, and a due date
then comes from planner items. Points and Grades-page scores must be numbers (a dot-decimal string is converted, "8,5"
is dropped; '' and null stay unknown, never 0). Class statistics go through `sensibleStatistics`. An object found by id
in another capture fills an assignment only when `looksLikeAssignmentOf` accepts it (not a user, module, folder,
group, course, calendar event or another course's assignment). Each value dropped from a working course's newest
capture becomes a `ValueIssue` (`valueIssues(snapshot)`, once per snapshot), plus each assignment page whose rubric
could not be read. The syllabus comes
from a `syllabus` capture or a course record carrying `syllabus_body`. New captures
arrive as a `changed` message, `dataVersion` changes, and `RefreshOnNewData` in `App.tsx` reloads what is on screen in place (`refreshAll()`; `DataProvider` itself is rebuilt only when `source` or `baseUrl` changes). A snapshot can hold
thousands of records: to find the newest one, the Canvas host or the last capture time, use `newestRecord`,
`snapshotHost` and `lastUpdatedAt` from `extensionApi/` (one pass) rather than copying and sorting `records`. `ExtensionStatus` (in the sidebar, under the courses) is a collapsible item: collapsed, a status dot with the same status in words (green up to date, amber partly synced or out of date, amber "Needs attention" when values were left out because they did not add up, red an unexpected format, pulsing while syncing) and how long ago; opened (remembered in `courseline.extension-status-open`), coverage, Sync now, per-kind freshness, this course, and warnings: an unexpected format (red), and the values left out (`issueSummary`: one line per course and kind, at most four, then "and N more", with what to do). Freshness is shown per kind of
data (assignments, grades, units, pages, files, announcements, upcoming work, course info) through `freshnessByType`
in `extensionApi/freshness.ts`: scoped to the open course on a course page, and to the pinned courses elsewhere. A kind every
course should have but that was never captured reads "not synced yet", or "not in Canvas menu" (not a warning, and not
clickable) when that tab is missing from the course's menu; anything older than a day is marked stale. Units count the
`modulesPage` capture and files the folder listings of that course. A chip whose own tab is hidden refreshes from the
page that still carries it (`KIND_PAGES` in `pullPlan.ts`: assignments from Grades, pages from the course home). Logging out of extension mode
sets `courseline.skip-extension` so the token form shows. `enableExtension()` (Connect, and Settings → Use the extension
instead) clears the skip flag **and any saved token**, then loads the extension's data. The Canvas address is typed in
the app (`CanvasConnection`) or the popup; both go through `applyCanvasAddress` in `extension/lib/canvasAddress.js`
(the app sends a `setCanvasHost` bridge message, which `background.js` answers).

## Messages

Canvas's Inbox loads its list through GraphQL (`GetConversationsQuery`: each
conversation with its subject, read state, participants and newest message; the inbox and the sent folder differ only
in the query's variables, which GraphQL captures now keep as `record.variables`). `mailFrom` merges those, any thread a
query brought in, and REST-shaped records (kind `conversation`). Canvas loads a thread only when it is clicked in its
own Inbox (no address for it), so **opening Messages in the app** has the extension read the inbox, the sent folder
and every thread itself (owner's decision, Oct 29, 2026): `refreshMail` (bridge.ts) → `bridge.js` (needs a click;
opening Messages is one; otherwise the screen offers "Load latest messages") → `background.js` `refreshMailViaTab`
(at most every two minutes; a background tab on `/profile/settings`) → `inject.js`, which makes GET requests only:
`/api/v1/conversations?scope=inbox|sent` and `/api/v1/conversations/:id?auto_mark_as_read=false` (nothing is marked
read). The answers are saved as `conversation` records keyed by list and by conversation. Not part of Sync now. Sending: the app's `sendMessage` (bridge.ts) → `bridge.js`
(needs a click; `cleanSendRequest`) → `background.js` `sendViaTab` (opens `https://<host>/profile/settings` in a
background tab: the Inbox page has no form token, the Settings page's forms do; a page that lands on the login screen
means the student is signed out, and says so) → `relay.js` → `inject.js`, which posts to `/api/v1/conversations/:id/add_message` or
`/api/v1/conversations` with the page's form token and sends the answer back (attachments, base64 in the
request, are uploaded first from the same tab with Canvas's three-step upload into the student's "conversation
attachments" folder, and their ids go with the message); the background saves it as a
`conversation` record (so the thread shows the message at once) and closes the tab. See [risk 17](../security.md#risk-register).

## Pinned courses

"Pinned" means the courses the student chose in the app (Settings → Choose your courses,
sent over the bridge as `appPinned`); until they have chosen, the courses on their Canvas dashboard (the latest
captured `dashboardCards`, stored as `pinned`). `ExtensionPinnedSync` keeps the extension's copy equal to the app's.
In the app, until the student chooses, `useVisibleCourses` shows only the captured (pinned) courses. Once a set is known, Sync now plans pages only for those courses, the popup and the app
count and list only those, and `background.js` stops keeping data for any other course (it remembers the set as
`pinned` in `chrome.storage.local`) **except the student's communities**: the app also sends the communities they have
not hidden (`setCommunityCourses`, stored as `appCommunities`; `keptCourseIds` in `lib/pinned.js`), so a community
sync (`planCommunities`, the Communities screen's Sync button) is kept. Hiding a community stops keeping it. Before a dashboard has been seen nothing is filtered. Data already stored for a
course that is later unpinned stays until **Clear captured data**, but nothing shows it. There is deliberately no
"include concluded courses" option for Sync now.
