# Routing

Defined in `App.tsx`. Unauthenticated users always get `LoginPage`. The dashboard, course list and course header are
bundled with the app; every other screen is `lazyPage(...)`, a chunk fetched on first visit. Navigation runs in a
transition (React Router 7), so the current screen stays up while the next one loads; `Suspense` in `Layout` and
`CourseLayout` shows a spinner on a direct load.

| URL | Component | Notes |
|---|---|---|
| `/` | `DashboardPage` | |
| `/courses` | `CoursesPage` | |
| `/courses/:courseId` | `CoursePagesPage` | Default tab ("Pages"). Inside `CourseLayout`. |
| `/courses/:courseId/pages` | redirect → `/courses/:courseId` | Old URL kept working. |
| `/courses/:courseId/assignments` | `CourseDetailPage` | |
| `/courses/:courseId/announcements` | `CourseAnnouncementsPage` | Announcements, newest first. |
| `/courses/:courseId/announcements/:topicId`, `…/discussions/:topicId` | `AnnouncementPage`, `DiscussionPage` | One post with its replies; also under `/communities/:courseId`. |
| `/courses/:courseId/files` | `CourseFilesPage` | |
| `/courses/:courseId/grades` | `CourseGradesPage` | |
| `/courses/:courseId/assignments/:assignmentId` | `AssignmentDetailPage` | Keeps the Assignments tab highlighted. |
| `/courses/:courseId/quizzes/:quizId` | `QuizRedirect` | A quiz link from Canvas HTML: redirects to the assignment it is graded as, else a card that opens it in Canvas. |
| `/courses/:courseId/assignments/:assignmentId/submission` | redirect → the assignment | The full submission opens in an overlay there now; old links kept working. |
| `/assignments` | `AssignmentsPage` | |
| `/courses/:courseId/export` | redirect to the course | the removed AI export tab's old address |
| `/calendar` | `CalendarPage` | |
| `/messages` | `MessagesPage` | Conversation list (and an empty pane on wide screens). Full-bleed: `Layout` adds no padding. See [Messages](messages.md). |
| `/messages/new` | `MessagesPage` | New message. `?context_id=course_<id>&user_id=<id>&user_name=…` (or `course`, `to`, `name`) fills in the course and person (`composeTarget`). |
| `/messages/:conversationId` | `MessagesPage` | One conversation; on a phone the list is hidden while it is open. |
| `/conversations` | redirect → `/messages` (`/messages/new` when the query has `user_id`; the query is kept) | Canvas's own Inbox and "message the teacher" links (`ComposeRedirect`). |
| `/settings` | `SettingsPage` | |
| `*` | "Page not found" | |
