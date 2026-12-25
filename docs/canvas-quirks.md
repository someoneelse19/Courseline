# Canvas quirks reference

Collected from the code comments and field experience. These explain code that otherwise looks odd. Rows marked
*(extension mode)* are about Canvas's own web pages, which the extension reads; the rest are about the REST API.

## The API in short

Canvas's own documentation: <https://canvas.instructure.com/doc/api/>.

| Topic | What to know |
|---|---|
| Address | `https://<school>/api/v1/...`, with an `Authorization: Bearer <token>` header on every request. |
| Lists | 10 items a page unless asked for more: `per_page=100` is the most. The next page's address is in the `Link` header (`rel="next"`); follow it exactly as it is (`getAll()` in `api/client.ts`). |
| Rate limits | A bucket of about 700 units that refills all the time; what is left is in `X-Rate-Limit-Remaining`. Avoid one request per course, prefer one that covers them all. |
| Dates | ISO 8601, in UTC. |
| CORS | Canvas usually answers browser calls that carry a token, but some schools block them: set `VITE_USE_DEV_PROXY=true` and restart `npm run dev`. |

## Quirks

| Quirk | Where it matters |
|---|---|
| A person **without a photo** still has an `avatar_url`: Canvas's placeholder, `/images/messages/avatar-50.png` on the school's host (`avatar-group-50.png` for a group), `/images/no_pic.gif` for a thumbnail it will not serve, or with Gravatar on a `secure.gravatar.com` address whose `d=` is that placeholder (canvas-lms `AvatarHelper#avatar_url_for_user`). A photo is `/images/thumbnails/<id>/<uuid>`. A photo that does not load shows in Safari on iOS as a blue square with a "?". | `lib/avatar.ts`, `components/PersonAvatar.tsx` |
| **Recent history** (`GET /users/self/history`) pages through every page view and only then drops the ones that are not history, API requests included, so with Courseline in use most pages are empty and the next one is still linked: on the school's Canvas, 50 pages covered about two days (Dec 17, 2026). Each `next` link carries `page=bookmark:<base64 of [time, id]>`, the time of the last page view covered. | `lib/canvasHistory.ts` reads back three weeks once, then only what is new (`bookmarkTime` says how far a page reached) |
| The **per-course notification switch** is a field of the user, not of the course: `notificationPreferencesEnabled(contextType: Course, courseId:)` on `User` (`legacyNode`); `Course` has no such field ("Field 'notificationPreferencesEnabled' doesn't exist on type 'Course'", school's Canvas, Dec 17, 2026). | `getCourseNotifications` |
| Lists default to **10 per page**; the next page is in the `Link` response header and is opaque. | `getAll` |
| Array params need brackets (`include[]=`). | `buildQuery` |
| **Rate limit returns 403, not 429**, with "Rate Limit Exceeded" in the body. | `toApiError` |
| **401 means two things:** a bad token **or** "not allowed" (the Files tab disabled, a quiz's hidden results: "Cannot view questions due to quiz settings"). Only the first logs you out. A bad token is always `Invalid`, `Expired` or `Revoked access token.`, in English; "not allowed" is mostly `"status": "unauthorized"` with a message **in the student's language**, so never test that text (until Dec 25, 2026 the app looked for "not authorized", and signed people out with Canvas in Spanish). Many endpoints give only a `message`: then the app asks `GET /users/self` once, and logs out only if that is a 401 too. Newer Canvas versions answer 403 where older ones answered 401. The `WWW-Authenticate` header cannot be read from the browser. | `api/tokenVerdict.ts`, `toApiError`, `tokenRejected` |
| Restricted/past-term courses come back **without a `name`** and `access_restricted_by_date: true`. | `getCourses` filters them |
| An **anonymous discussion**'s replies are not served by `/discussion_topics/:id/view`; GraphQL's `discussionEntriesConnection` has them, with `anonymousAuthor.shortName` ("current_user" for the student's own) instead of the author. | `getTopicReplies` |
| **Missing work with an automatic zero** (the late policy's missing deduction) is `workflow_state: "graded"` with `missing: true`, `submitted_at: null` and `attempt: null`. | `isDone`, `assignmentStatus`, `attemptsInfo` |
| Extra attempts a teacher grants are on the **submission** (`extra_attempts`), not the assignment. | `attemptsInfo` |
| `computed_current_score` etc. are `null` when grades are hidden or nothing is graded: show "—", not 0. | `getGrade`, `formatGrade` |
| Modules with **>50 items** omit `items`. | `getModules` refetches them |
| Many schools **hide the Pages tab**: `/pages` fails, `/pages/:slug` works. | `getPages` discovery chain |
| Module `Page` items' `html_url` is the *module-item* URL, not the page: use `page_url` (the slug). | Files tab |
| Different slugs can resolve to the **same page**. | `getPages` de-dupes |
| **Files tab hidden** → `/courses/:id/files` is 401/403, but files are reachable via modules. | `getCourseFiles` |
| File downloads **redirect to another host** (file storage). | proxy `followRedirects`, `getBlob` |
| `file.url` from `GET /files/:id` is **pre-signed** (verifier in the URL): works without a session or auth header. | file viewer |
| Web links to files (`/courses/1/files/2`) are the Canvas **UI**: need a login session, refuse to be embedded in frames. | why we use the API |
| Posting a submission comment needs the **real user id**, not `self`. | `postSubmissionComment` |
| `due_at` can be null; per-student overrides are not reflected. | everywhere |
| `score_statistics` (class min/median/max) may be rejected or absent depending on the install and the instructor's settings. | `getAssignmentGroups` retries without it; the class median tile shows only when some graded assignment has it |
| Canvas IDs are numbers but can exceed 2^53 on some shards (`Accept: application/json+canvas-string-ids`). | not handled; noted |
| The account-wide `/announcements` only returns a window around today (two weeks back, four ahead) unless dates are given, so older announcements vanish. | `getAnnouncements` asks the course's `discussion_topics?only_announcements=true` instead |
| A course's `discussion_topics` list leaves announcements out. | `getDiscussions` and `getAnnouncements` use the same address |
| A topic's `/view` (its replies) is a copy Canvas prepares in the background: **503** until it is ready, newer replies and edits apart in `new_entries`, names only in `participants`, and 403 `require_initial_post` when students must reply first. | `getTopicReplies`, `TopicReplies` |
| A reply to a topic takes **one file**, sent in the POST itself (multipart `attachment`), not through the three-step upload; whether students may attach is the topic's `permissions.attach`. A closed topic has `locked`, and a group discussion (`group_category_id`) has one copy per group. | `postReply`, `canReply` |
| `/users/self/upcoming_events` mixes calendar events in with assignments. | `getUpcoming` keeps type `assignment` only |
| `/calendar_events` takes at most **10 `context_codes[]`** per request; with none it answers only the user's own calendar. | `getCalendarEvents` asks in groups of 10 |
| A planner item's `html_url` is a path (`/courses/1/pages/x`), and an item is done when its override says `marked_complete` (or, without one, when it is submitted). Notes are created with `details` but come back with `description`. | `TodoCard`, `lib/dashboard.ts` |
| The planner (`/planner/items`) has no work without a due date, no scores and no lock dates, and says `graded: true` with no `posted_at` for a grade not posted yet. A graded discussion or quiz comes with the discussion's or quiz's own id as `plannable_id`, not its assignment's. | `lib/plannerWork.ts`; the courses it can't tell about are read from their own lists |
| `POST /groups` ignores a course: it always makes a group of the whole school. The one that makes a group inside a course takes Canvas's own session, not a token. | `createGroup`; New group links to the course's groups page in Canvas for those |
| Course pacing has no API for students; the dates it gives are the assignments' own due dates. | `lib/pace.ts` |
| Names can carry stray spaces ("Ana Pérez "), so compare and insert them trimmed. | `getMentionable` |
| A topic's author can no longer delete it once it has a reply; with its replies deleted, they can again. | `permissions.delete` decides whether Delete shows |
| Asking for the inbox settings where the school has them off is a GraphQL error, not an empty answer. | `getInboxSettings` |
| `include[]=read_status` on a submission **marks it read** while answering (and the multi-assignment submissions list does not take it). | `getSubmissionReadStates` reads the state through GraphQL instead |
| `PUT …/submissions/:userId/read` and `PUT …/discussion_topics/:id/read` answer 204 with no body. | `client.send` accepts an empty body |
| Submission comments and rubric scores come only when asked for, with `include[]=submission_comments` / `rubric_assessment` on `submissions/self`; `include[]=submission` on the assignment does not carry them. | `getMySubmission` |
| `include[]=body` on `/pages` still leaves some pages without a body (block-editor pages, or a Canvas that ignores it). | `getPages` fetches those one by one |
| The inbox has no reply to one message: `add_message` only adds to the conversation. | `withQuote` / `splitQuote` quote it in the text |
| In the **sent** folder (`/conversations?scope=sent`) your own newest message is in `last_authored_message(_at)`; `last_message(_at)` may be empty. | `getConversations`, `mailFrom` |
| `/conversations/unread_count` sends the number as a **string**. | `getUnreadCount` |
| **Past outcome results** (`GET /courses/:id/outcome_results`) may be refused to students even where the rollups are allowed; each result names what it was on through `links.alignment` (`assignment_<id>`…), looked up in `linked.alignments`. Unverified on the school's Canvas. | `toOutcomeHistory` |
| **Help links** (`GET /accounts/self/help_links`) may be refused to students (Canvas's own menu reads them through its pages); some entries are actions of Canvas's page (`#teacher_feedback`, `#create_ticket`), not addresses. Unverified on the school's Canvas. | `getHelpLinks`, `lib/helpLinks.ts` |
| The **course catalogue** (`GET /search/all_courses`) answers with the course records as stored, not Canvas's API course object, and possibly wrapped (`{ "course": {…} }`); only the fields the catalogue shows are kept (`toCatalogueCourse`). **ePub copies** are answered about either as the copy or as its course (`{ id, name, epub_export }`), and the list as `{ courses: [...] }` (`toEpubExport`, `getEpubCourses`). Both unverified on the school's Canvas. | `api/canvas/courses.ts` |
| A **course nickname** must be under 60 characters (`PUT /users/self/course_nicknames/:id`), and once set the courses API names the course by it (`name`), Canvas's own name moving to `original_name`. Muting a course's notifications is GraphQL only (`updateNotificationPreferences` with `contextType: Course`; read back as `Course.notificationPreferencesEnabled`). The read answers with `errors` next to the data it could resolve, so it is read with `partial: true` (an error for one course must not hide the rest). | `lib/courseSync.ts`, `CourseNotifications` |
| **Forwarding is undocumented:** `POST /conversations` takes `forwarded_message_ids[]` (Canvas's own inbox forwards this way; the API documentation lists no such parameter), and `add_recipients` works only on a group conversation (`private: false`). Not yet tried on the school's Canvas. | `createConversation`, `ForwardForm`, `AddPeopleForm` |
| `GET /conversations/:id` **marks the conversation read** while answering, so the thread already says "read" and only the inbox list still says unread. `auto_mark_as_read=false` reads it without that. | `Thread` in `MessagesPage.tsx` checks the list too, then calls `markConversationRead`; the extension reads threads with `auto_mark_as_read=false` |
| A thread's `messages` come **newest first**. | `threadDays` sorts them oldest first |
| Message attachments are uploaded first, one at a time, into the student's own files (`/users/self/files` with `parent_folder_path: 'conversation attachments'`); the message then carries their `attachment_ids`. | `uploadAttachments` in `api/canvas/messages.ts`, `uploadAttachment` in `inject.js` |
| `POST /conversations` to several recipients starts one private conversation per recipient unless `group_conversation: true` is sent, and answers with an **array**. | `createConversation`, `sendRequestFor` |
| Message attachment `url`s carry a `verifier`: they open for anyone who has them. | the extension strips them (`stripSensitive`), so in extension mode an attachment opens the conversation in Canvas |
| Canvas's "message this person" link is `/conversations?context_id=course_1&user_id=5&user_name=…`. | `ComposeRedirect` in `App.tsx`, `composeTarget` |
| `/courses/:id/users` takes `search_term` (two characters or more, matched by Canvas against names, not accent-insensitive) and `user_ids[]`; with them one page answers New message without reading a class of thousands. | `findClassmates` |
| `GET /courses/:id/tabs` is the course menu as the student sees it; external (LTI) tools are `type: 'external'`, id `context_external_tool_<id>`, with a `url` to `sessionless_launch` (which answered 403 to a cookie session at the owner's school). | `getCourseTabs`, the Discussions and Tools tabs |
| Every Canvas page is sent with **`frame-ancestors`** limited to the school's own Canvas hosts, so no Canvas page (a tool, a quiz) can be shown in a frame elsewhere. `display=borderless` shows an external tool (it then fills the page, on the tool's host) without Canvas's menus. | `lib/canvasTab.ts`: tools and quizzes open in a new tab |
| New Quizzes are an external tool: the assignment has `is_quiz_lti_assignment: true` and `submission_types: ['external_tool']`, the submission is `basic_lti_launch` with a `url` back into the tool, and its `score` is a floating-point sum (7.1999999999999975). There is no student API for its questions. | `isQuiz`, `formatPoints`, **Your answers** |
| Who a student can write to: `/courses/:id/users` with `enrollment_type[]` and `include[]=enrollments`; the role is only in each enrollment's `type` (`TeacherEnrollment`, `TaEnrollment`). | `getCourseRecipients`, `getCourseStaff` |
| *(extension mode)* Canvas's Inbox loads through GraphQL; the inbox and the sent folder differ only in the query's variables, and a thread loads only when it is clicked. GraphQL ids are base64 of `"<Type>-<id>"`. | `mailFrom`, `plainId`; why opening Messages has the extension read the mail itself (`refreshMailViaTab`) |
| *(extension mode)* The Inbox page carries no form token; the student's Settings page (`/profile/settings`) does (`input[name=authenticity_token]`). | `sendViaTab` and `refreshMailViaTab` open `/profile/settings` |
| *(extension mode)* The student Grades page fetches no assignments or scores: they are in `window.ENV`, and the names only in the `#grades_summary` table. | `readPage` in `inject.js`, `gradesPageGroups` |
| *(extension mode)* The class statistics under a grade (`#score_details_<id>`) have their labels in the student's language, and the page's language does not say how the numbers are written (a Spanish page still writes `6.88`). | `inject.js` reads them by position and each number by its own shape; `sensibleStatistics` keeps them only when they are in order and fit the points |
| *(extension mode)* A course tab the school hides only redirects to the course home; which tabs show is only in the page's `#section-tabs`. The API ignores the course menu. Exceptions seen on one school (Oct 30, 2026): `/courses/<id>/discussion_topics` opened (200, no redirect) although Discussions was not in the menu, and each assignment's own page (`/courses/<id>/assignments/<aid>`) opens and is drawn on the server, with no API call for the assignment (its dates are localized text; the numbers are in `ENV`). | `hiddenSections`; `pullPlan.ts` skips those pages except `ALWAYS_TRIED`; `listPage` says whether a list page opened; `assignmentPage` |
| *(extension mode)* The Modules page draws its modules into the HTML (no API call carries them), and its items late. | `readLatePage` in `inject.js` reads `#context_modules` when the page is parsed, on load, and once more just before the page reports it has gone quiet |

## The end of a quiz

Read in Canvas's published code on Dec 25, 2026 (`quiz_submission_service.rb`, `quiz_submission.rb`, `quiz_eligibility.rb`,
`quiz_submissions_api_controller.rb`); not tried on the school's Canvas. `pages/QuizTakePage/useHandIn.ts` relies on it.

- **A time limit that runs out** does not stop the API at once: answers are taken until 5 minutes after `end_at` ("quiz
  submission is overdue" from then on), and the hand-in (`/complete`) has no such limit.
- **How long is left** is asked of Canvas (`…/submissions/:id/time`) and counted from there by the time that really passed
  (`useTimeLeft.ts`), as the computer's clock may be off or be set meanwhile. After such a jump, or a sleep, it is asked again.
  It counts from when it was asked: a slow answer would else make the clock late, and a quiz that closes refuse the hand-in.
  With a time limit, an answer slower than the time it leaves gives no end: it is asked again, and a hand-in a little late is taken.
- **A quiz that closes** (`lock_at`) stops it at that moment: answers and the hand-in are both refused with 400 "quiz is
  locked". So an attempt that ends with the quiz is handed in 6 seconds before, up to 15 where saves have been slow. An attempt's `end_at` is the earlier of
  its time limit and `lock_at`, or with neither the end of the student's enrolment.
- **Canvas hands in by itself** an attempt whose end has passed, with the answers it has, but only once something asks
  about it: `GET /courses/:id/quizzes/:qid/submissions` does (in the background, so the next request shows it).
- A second hand-in is refused with 400 "quiz submission is already complete". So a hand-in Canvas does not answer can safely
  go again: `useHandIn.ts` gives Submit back after 30 seconds, and takes that refusal as handed in.
- **Saves can undo each other**: a save reads all the attempt's answers, adds its own and writes them all back, with no
  lock. Two at the same moment can lose one although both answer 200. One request with several answers is safe, but one
  invalid answer in it refuses them all. A flag is such a save too. `useAnswerSaver.ts` sends one at a time.
  A save that is given up on may still land later, and put back what it had read: what ran beside it is sent once more
  when nothing is on its way any more (not "Saved" until then), or named to the student as uncertain. A refusal counts
  however late it comes. What is on its way is kept for the attempt, not the page: when the student leaves and comes
  back, the new page sends again what Canvas may lack and the page left sends nothing more; until then the page left does it.
- **One question at a time**: the API gives a student no questions of such a quiz (401 "Cannot receive one question at a
  time questions in the API", which Courseline would take for a bad token), although it starts an attempt; with
  `cant_go_back` it refuses to start, answer or hand in too (501). LockDown Browser is refused with 403. These, and a kind
  of question Courseline does not know, are taken in Canvas (`takenInCanvas`). An address the quiz does not allow is
  refused at the start (403), before an attempt is used.
