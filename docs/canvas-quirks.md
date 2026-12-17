# Canvas quirks reference

Collected from the code comments and field experience. These explain code that otherwise looks odd. Rows marked
*(extension mode)* are about Canvas's own web pages, which the extension reads; the rest are about the REST API.

| Quirk | Where it matters |
|---|---|
| The **per-course notification switch** is a field of the user, not of the course: `notificationPreferencesEnabled(contextType: Course, courseId:)` on `User` (`legacyNode`); `Course` has no such field ("Field 'notificationPreferencesEnabled' doesn't exist on type 'Course'", school's Canvas, Dec 17, 2026). | `getCourseNotifications` |
| Lists default to **10 per page**; the next page is in the `Link` response header and is opaque. | `getAll` |
| Array params need brackets (`include[]=`). | `buildQuery` |
| **Rate limit returns 403, not 429**, with "Rate Limit Exceeded" in the body. | `toApiError` |
| **401 means two things:** bad token ("Invalid access token") **or** "not authorized" (e.g. Files tab disabled). Only the first logs you out. | `toApiError` |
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
