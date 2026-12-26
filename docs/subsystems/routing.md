# Routing

Defined in `App.tsx`. Unauthenticated users always get `LoginPage`, and `UnreachablePage` shows while Canvas cannot
be asked about a saved token ([Authentication](auth.md)). The dashboard, course list and course header are
bundled with the app; every other screen is `lazyPage(...)`, a chunk fetched on first visit. Navigation runs in a
transition (React Router 7), so the current screen stays up while the next one loads; `Suspense` in `Layout` and
`CourseLayout` shows a spinner on a direct load.

| URL | Component | Notes |
|---|---|---|
| `/` | `DashboardPage` | |
| `/courses` | `CoursesPage` | |
| `/courses/:courseId` | `CoursePagesPage` | Default tab ("Pages"). Inside `CourseLayout`. modules-links: arriving here from outside the course (no `?page=`), `CourseLayout` follows the course's Canvas home (`default_view`): `assignments` → `/assignments`, `syllabus` → `/syllabus` when the course menu has it and the course wrote one (an empty syllabus stays on Pages); anything else stays on Pages (`courseHome`). Coming back to the Pages tab through history stays there. |
| `/courses/:courseId/pages` | redirect → `/courses/:courseId` | Old URL kept working. |
| `/courses/:courseId/assignments` | `CourseDetailPage` | `?view=units` shows it by unit. |
| `/courses/:courseId/announcements` | `CourseAnnouncementsPage` | Announcements, newest first. |
| `/courses/:courseId/announcements/:topicId`, `…/discussions/:topicId` | `AnnouncementPage`, `DiscussionPage` | One post with its replies; also under `/communities/:courseId`. |
| `/groups/:groupId/announcements/:topicId`, `/groups/:groupId/discussions/:topicId` | `GroupDiscussionPage` (`TopicPage.tsx`, optional `back` prop) | A group's own discussion, read with `getDiscussionTopic({ groupId })`. A course's group discussion (`group_category_id`, no `root_topic_id`) shows a note linking here, to the student's group's copy from `group_topic_children` (`groupCopyOf`, `discussionRoute` in `lib/discussions.ts`). |
| `/courses/:courseId/files` | `CourseFilesPage` | |
| `/courses/:courseId/grades` | `CourseGradesPage` | |
| `/courses/:courseId/syllabus` | `CourseSyllabusPage` | Syllabus tab (course tabs): `syllabus_body` through `HtmlContent`, "Open in Canvas". Shown when the Canvas menu has `syllabus`, or the menu cannot be read and the syllabus is not empty (`emptySyllabus`). |
| `/courses/:courseId/tools` | `CourseToolsPage` | Quizzes, Outcomes (each assessed one with its **Past results** on demand), Conferences, Collaborations, external tools and "More from Canvas": every visible internal menu entry with no Courseline screen (`unmappedTabs`), plus any of the three sections Canvas refused, as "Open in Canvas" cards. |
| `/courses/:courseId/assignments/:assignmentId` | `AssignmentDetailPage` | Keeps the Assignments tab highlighted. |
| `/courses/:courseId/quizzes/:quizId` | `QuizRedirect` | A quiz link from Canvas HTML: redirects to the assignment it is graded as, else (a practice quiz or survey) to its take page with a token, and without one a card that opens it in Canvas. |
| `/courses/:courseId/quizzes/:quizId/take` | `QuizTakePage` | A classic quiz taken in Courseline (`pages/QuizTakePage/`, token mode). Reached from **Take quiz** on the assignment page, the Tools tab and `QuizRedirect`. |
| `/courses/:courseId/modules/items/:itemId` | `ModuleItemRedirect` | A link to one unit item from Canvas HTML: the item is found in the course's units (else `module_item_sequence` by its id) and opens where Courseline shows it (an assignment, quiz or discussion on its page, a page in the Pages tab, a file in the viewer); a link or tool is a card to click; anything else lands on the Pages tab. |
| `/courses/:courseId/assignments/:assignmentId/submission` | redirect → the assignment | The full submission opens in an overlay there now; old links kept working. |
| `/assignments` | `AssignmentsPage` | |
| `/courses/:courseId/export` | redirect to the course | the removed AI export tab's old address |
| `/calendar` | `CalendarPage` | `?view=day\|week\|year` (none: month), `?date=YYYY-MM-DD` (none: today). On a phone also `view=search&q=` and `open=e<id>` or `n<id>` (an event's or note's screen); `week` shows the month |
| `/messages` | `MessagesPage` | Conversation list (and an empty pane on wide screens). Full-bleed: `Layout` adds no padding. See [Messages](messages.md). |
| `/messages/new` | `MessagesPage` | New message. `?context_id=course_<id>&user_id=<id>&user_name=…` (or `course`, `to`, `name`) fills in the course and person (`composeTarget`). |
| `/messages/:conversationId` | `MessagesPage` | One conversation; under 810 px (a phone, an iPad mini upright) the list is hidden while it is open. |
| `/conversations` | redirect → `/messages` (`/messages/new` when the query has `user_id`; the query is kept) | Canvas's own Inbox and "message the teacher" links (`ComposeRedirect`). |
| `/settings` | `SettingsPage` | Opens on General; `?tab=appearance`, `courses`, `notifications` and `account` open those tabs (`?tab=connection`, an old name, opens Account). |
| `/groups` | `GroupsPage` | The student's groups (token mode); groups of ended courses under "Past groups". Sidebar link only with a token, while the student is in a current group (unless switched off in Settings → General → Sidebar); a course's groups are always in its People tab. |
| `/groups/:groupId` | `GroupPage` | One group on one page: announcements, discussions, pages, files, people, each only when the group's menu has it. |
| `/files` | `MyFilesPage` | The student's own files (token mode); `?folder=<id>` opens a subfolder. Sidebar link only with a token, once switched on in Settings → General → Sidebar. |
| `/courses/:courseId/people?view=groups` | `CoursePeoplePage` | The People tab's Groups view (token mode). |
| `*` | "Page not found" | |

## Going back

`BackLink` (`components/ui.tsx`) goes to the screen the student came from, not to a fixed one: the same step as the
browser's back button (`navigate(-1)`), labelled with that screen's name. Its `to` and text are the fallback for a screen
opened directly, and the text is also used when the student did come from there. A page cannot read the browser's history,
so `TrailProvider` (`context/TrailContext.tsx`) keeps its own list of the tab's screens (`lib/trail.ts`: React Router's
key and the address of each entry, in sessionStorage, the newest 50). Beside a title it is a `BackRow`,
an arrow alone on a phone. For a back button of another shape, use
`useBack(fallback)` and put its `to` and `onClick` on a `<Link>`. Choices on a screen (a tab, a view) replace the address,
so Back never steps through them, and steps with the same address as this screen are passed over.
In Messages, conversations opened one after another beside the list are passed over too (`over`, `MessagesPage/BackArrow.tsx`):
the arrow goes to the list. The browser's own Back goes through them one by one.

- **The home-screen app, closed and opened again.** iOS may empty sessionStorage and the browser's history while it opens
  the same address. So there (`display-mode: standalone`) the trail is also in localStorage, for a day, and `resume`
  goes on from it. The screens in it are then no longer in the browser's history: when the app has too few
  entries of its own there (React Router's `history.state.idx`), or going back does nothing within 400 ms, the screen
  opens in this one's place (`stepBack`), unless the student has opened something else meanwhile.
- **Leaving a screen that is finished with** (a conversation archived, a post deleted): `useLeaveTo()`, not
  `navigate('/messages')`, which would leave the list in the history twice.
- **What opens once a request is done** (the new discussion, group, page or conversation, the list after deleting) opens only
  if the form that asked is still on screen: `useOnScreen()`, which `useLeaveTo` has in it. Whoever left meanwhile stays
  where they are; the lists still load again.
- **A link one level up** (a folder's): `useUp(to)`, a step back when the student came from there.
- **How a screen was set** (its tab, its filter, what was searched for) is there again on Back: `useKept(name, initial)`
  instead of `useState`. Arriving anew starts from `initial`. It is kept in memory, so not over a reload. What has a place
  in the address stays there.
- **Where it was scrolled**: `hooks/useScrollMemory.ts`, for every screen.
- **"#" links inside Canvas text** scroll without a step in the history (`HtmlContent`).

### Text left unsaved

Going back never waits for an answer: holding up the browser's history is fragile on an iPhone. So text typed in an editor
(`RichTextOverlay`), in a message, a comment, the box under the replies, a new discussion's or group's card, a submission, a rubric or the
calendar's and To do's event and note forms, or in Settings → Account (the Canvas profile, a new email or phone, the
signature and automatic reply) is kept instead: `useUnsaved(id, now)` (`context/TrailContext.tsx`), instead of `useState`.
Never an access token: `TokenForm` and the Canvas address in it keep nothing.

- `id` says what is written, with the numbers of its course and of itself (`page courses/1 cells`, `reply 1 92 all`), so it
  can never come back in another one. Opening the same again starts with the text, and `<TypedBack>` says so, with
  **Discard** to start over. The form's `restart` clears its error as well: it was about the discarded text.
- A new event or note is kept for the day its form was opened on. When its own day is another by then, the note says which.
- When what the form starts from (`now`) is no longer what it was, the note says that too: the text was changed in Canvas
  since, and saving replaces that change.
- A sheet or popover tells its forms that they are discarded with a `reset` event (`Calendar/useTyped.ts`); a form's
  `onReset` is `forget`. The form is `inert` while it is sent. It is marked `data-typed` while it has text of its own, so that
  closing asks also when that text came back from before, or is under the other tab (New event's Event and Note, which
  share one `useUnsaved` on the computer as on the phone).
- A form that a button opens opens by itself when it has text kept (`useHasUnsaved`), as the profile's fields do.
- A course's nickname has no Save: leaving its field saves it, and so does leaving the page
  (`useLeaving`). When the sign-in ends or another student takes the tab over, what is half typed is dropped.
- Saving (through `send`), discarding and logging out in this tab remove it. A sign-in that ends by itself does not
  ([When the sign-in ends](auth.md#text-not-sent-when-the-sign-in-ends)). While it is being sent it is not offered in another form,
  so nothing is sent twice; if that fails it is there again, and the note says that it could not be sent. In memory only
  (`lib/unsent.ts`): a reload loses it. Files chosen are kept with it (`useAttachments` works on the form's own fields).
- A quiz's answers have their own way (`useAnswerSaver`). An assignment's text is also a draft in this browser, so the note
  shows only when there is more than that draft.
