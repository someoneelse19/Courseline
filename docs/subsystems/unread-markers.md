# Unread markers (Canvas is the source of truth)

Every "new" marker (the dot and **New** labels on announcements, the community count in the sidebar, the course tab
dots, **New feedback** on assignments, the Assignments page tabs and the Grades rows and filters, the Messages badge) follows Canvas's own read state
wherever Canvas has one and the app can see it, and marks things read in Canvas when they are read here, so Canvas and
Courseline show the same dots. `hooks/useReadState.ts` holds the rules.

| What | Unread when (token) | Marked read (token) | Extension, or Canvas's state unknown |
|---|---|---|---|
| Announcements (course and community) | Canvas's `read_state` is `unread` (whatever was seen here) | opening the course's Announcements tab, the communities feed or a community's page (they show the posts in full), or a post's own page: `markTopicRead` for each one Canvas has unread, 4 at a time | `lib/seen.ts`'s record (Canvas's `read_state` from the captured page still counts) |
| Replies to announcements and discussions | the topic's `unread_count` in the list ("2 new replies" on its row; an announcement with some also counts for the tab's dot, not for the communities count), and `unread_entries` in its `/view` for each reply's dot | opening its replies (its page, or **Show replies**): `markRepliesRead`, one request; the dots stay for the visit | no marker |
| Feedback (grade, comments, rubric) | GraphQL `readState` is `unread`, or `unreadCommentCount` > 0, or `hasUnreadRubricAssessment` (one query per course, `submissionReadStates:<courseId>`; a screen's combined query is `submissionReadStatesOf:<ids>`, never the same key, or with one course it would wait on itself) | opening the assignment, or its row on the Grades page (`useOpenFeedback`): `markSubmissionRead` (whole submission, then its comments) | `lib/feedback.ts`'s record; a course whose GraphQL fails falls back too (console: `[read state] …`) |
| Messages | the conversation's `workflow_state` ([Messages](messages.md)) | opening it | captured state; nothing is marked |
| New assignments (tab dot) | Canvas has no read state for assignments | — | always `lib/seen.ts` |

Why GraphQL for feedback: REST gives a submission's `read_status` only with `include[]=read_status`, which **marks it
read** while answering, and the multi-assignment submissions list does not offer it at all. GraphQL's
`submissionsConnection` reads the state without changing it.

Between marking something read and the next fetch of Canvas's lists, `lib/canvasRead.ts` hides its dot (this visit
only). A mark that fails (no permission in some community) stays read here for the visit and shows again after a reload,
since Canvas still has it unread. Opening the communities feed for the first time with a token marks every post Canvas
has unread there as read in Canvas (communities often hold many old unread posts).
