# Endpoints in use

All paths are under `/api/v1`, except `getSubmissionReadStates`, which is GraphQL (`POST /api/graphql`). Function names are in `api/canvas.ts`. `extension/extensionApi/` has a function of the
same name for each one, answering from captured data; the bracketed notes say where that data comes from when it is not
the same endpoint's captured answer. There, `getFile`, `downloadFile`, `markModuleItemRead`, `postSubmissionComment`,
`uploadSubmissionFile`, `submitAssignment`, `getSubmissionReadStates`, `markSubmissionRead` and `markTopicRead` reject with "needs a Canvas access token" (the app does not call the last three there); sending a message is the one
write that works (through the extension).

| Function | Canvas endpoint | Used by |
|---|---|---|
| `getProfile` | `GET /users/self/profile` | login check, header name |
| `getCourses` | `GET /courses?enrollment_state=active&include[]=total_scores&include[]=term` | most pages (filters out restricted stubs) |
| `getCourse` | `GET /courses/:id` (same includes) | course header, grades page |
| `getCourseSyllabus` | `GET /courses/:id?include[]=syllabus_body&include[]=term` (extension mode: the syllabus page's `ENV.SYLLABUS_BODY`) | Claude connector |
| `getConversations(scope)` / `getConversation(id)` / `getUnreadCount` | `GET /conversations?scope=inbox\|sent&per_page=50`, `GET /conversations/:id` (Canvas marks it read when it answers), `GET /conversations/unread_count` (extension mode: the captured mail, `mailFrom`: Canvas's Inbox GraphQL plus the lists and threads the extension read; the count is the captured inbox's unread conversations) | Messages, sidebar badge (refetched every 60 s while the tab is visible) |
| `markConversationRead` | `PUT /conversations/:id` (`conversation: { workflow_state: 'read' }`) (extension mode: does nothing) | opening an unread conversation (token mode only) |
| `replyToConversation` / `createConversation` | `POST /conversations/:id/add_message`, `POST /conversations` (`group_conversation: true`, `context_code`, `attachment_ids` after uploading each file, one at a time, with the three-step upload to `POST /users/self/files`, `parent_folder_path: conversation attachments`) (extension mode: sent by the extension from a background Canvas tab, `sendMessage` in `bridge.ts`; see [Messages in extension mode](extension-mode.md#messages)) | Messages |
| `getCourseRecipients` | `GET /courses/:id/users?enrollment_type[]=teacher&enrollment_type[]=ta&enrollment_type[]=student&include[]=enrollments` (extension mode: the People page's class list, `peopleFrom`) | New message in extension mode (teachers and classmates); with a token New message uses `getCourseStaff` / `findClassmates` instead |
| `searchCoursePeople(id, term)` | `GET /courses/:id/users?enrollment_type[]=student&search_term=…&include[]=enrollments&include[]=email&include[]=avatar_url`, at most 200 (`PEOPLE_SEARCH_MAX`); `needsToken` in extension mode | People tab search while its list is cut short |
| `getCourseStaff` / `findClassmates(id, { term?, userIds?, limit? })` | `GET /courses/:id/users` with `enrollment_type[]=teacher&enrollment_type[]=ta` (in full), and with `enrollment_type[]=student` plus `search_term` or `user_ids[]`, one page of at most 30; `needsToken` in extension mode | New message with a token |
| `getCoursePeople(id, everyone?)` → `{ people, complete, more }` | two reads of `GET /courses/:id/users`: `enrollment_type[]=teacher&enrollment_type[]=ta` in full, and `enrollment_type[]=student` up to 500 unless `everyone` (`client.getUpTo`); both with `include[]=enrollments&include[]=email&include[]=avatar_url`: role, photo, and email / student id (`sis_user_id`, else `login_id`) when Canvas includes them (extension mode: `peopleFrom`, no email or id) | People tab |
| `getAssignments` | `GET /courses/:id/assignments?include[]=submission&order_by=due_at` | Assignments tab, All assignments page, Calendar |
| `getAssignment` | `GET /courses/:id/assignments/:aid?include[]=submission&include[]=score_statistics` (retries without `score_statistics` on a plain 400) | assignment page |
| `getMySubmission` | `GET /courses/:id/assignments/:aid/submissions/self` (+ comments, rubric includes; `{ history: true }` adds `submission_history`, whose quiz attempts carry per-question `submission_data`) | assignment page, submission page, Claude connector (grades) |
| `getQuizzes`, `getMyQuizSubmissions` | `GET /courses/:id/quizzes`, `GET /courses/:id/quizzes/:qid/submissions` (classic quizzes only; extension mode: needs a token) | Claude connector (quiz results) |
| `getQuizQuestionsForAttempt`, `getQuizSubmissionQuestions` | `GET /courses/:id/quizzes/:qid/questions?quiz_submission_id&quiz_submission_attempt` (answer weights, often refused to students), else `GET /quiz_submissions/:id/questions?include[]=quiz_question` (the student's answers, no weights) | Claude connector (quiz results) |
| `getAssignmentGroups` | `GET /courses/:id/assignment_groups?include[]=assignments&include[]=submission&include[]=score_statistics&scope_assignments_to_student=true` (retries without `score_statistics` on a plain 400) | grades page |
| `getModules` / `getModuleItems` | `GET /courses/:id/modules?include[]=items&include[]=content_details` / `.../modules/:mid/items` | Pages tab, Files tab |
| `getPages` / `getPage` | `GET /courses/:id/pages?include[]=body`, `.../pages/:slug` (only for pages listed without a body), `.../front_page` | Pages tab, Files tab |
| `getCourseFiles` | `GET /courses/:id/files` (returns `null` if the Files tab is hidden) | Files tab |
| `getFile` | `GET /files/:id` (gives the pre-signed `url`) | file viewer |
| `downloadFile` | fetches that signed URL's bytes | file viewer |
| `markModuleItemRead` | `POST /courses/:id/modules/:mid/items/:iid/mark_read` | opening a file from a module row |
| `postSubmissionComment` | `PUT /courses/:id/assignments/:aid/submissions/:userId` | Reply box |
| `uploadSubmissionFile` | `POST /courses/:id/assignments/:aid/submissions/self/files`, then the returned upload URL, then the confirmation URL | submission form |
| `submitAssignment` | `POST /courses/:id/assignments/:aid/submissions` (JSON `{ submission: { submission_type, body \| file_ids } }`) | submission form |
| `uploadEditorFile` | `POST /users/self/files` (`parent_folder_path: Uploaded Media`, as Canvas's editor does), then the three upload steps | images and documents in the text-entry editor; embedded at `/users/:uid/files/:id/preview?verifier=<uuid>`, linked at `/users/:uid/files/:id?verifier=<uuid>&wrap=1` |
| `getUpcoming` | `GET /users/self/upcoming_events` | the Claude desktop connector's `get_upcoming` (the dashboard reads each course's assignment groups instead, since Nov 23, 2026) |
| `getAnnouncements` | `GET /courses/:id/discussion_topics?only_announcements=true&order_by=recent_activity` (not the account-wide `/announcements`, which only returns a window around today), then sorted by `posted_at`, newest first | Announcements tab |
| `getDiscussions` | `GET /courses/:id/discussion_topics?order_by=recent_activity` | Discussions tab |
| `getTopicReplies` | `GET /courses/:id/discussion_topics/:tid/view?include_new_entries=1` (asked again on a 503), as one list with names, `parent_id` and `unread`; `needsToken` in extension mode | a post's page, "Show replies" |
| `postReply` | `POST /courses/:id/discussion_topics/:tid/entries`, or `…/entries/:eid/replies`: `message` as HTML (`textToHtml` in `lib/messages.ts`), with a file as multipart (`attachment`, one at most) | the reply box |
| `markRepliesRead` | `PUT /courses/:id/discussion_topics/:tid/read_all` (204; the topic and every reply) | opening a post's replies |
| `getCourseTabs` | `GET /courses/:id/tabs` (hidden entries dropped, by `position`); `needsToken` in extension mode | whether the Discussions and Tools tabs show; the Tools tab's external tools |
| `getSubmissionReadStates` | GraphQL `course(id) { submissionsConnection(filter: { states: [unsubmitted, submitted, pending_review, graded] }) { nodes { readState unreadCommentCount hasUnreadRubricAssessment assignment { _id } } } }`, 100 a page (a student gets only their own) | unread feedback dots and markers |
| `markSubmissionRead` | `PUT /courses/:id/assignments/:aid/submissions/:userId/read` (204), then `.../read/comment` (comments as viewed; a failure there is ignored) | opening an assignment with unread feedback |
| `markTopicRead` | `PUT /courses/:id/discussion_topics/:tid/read` (204) | Announcements tab, communities feed and page |
