# Cache and hooks

- `DataContext` provides a `QueryStore` holding `{ data, loading, error, fetchedAt }` per key. `useQuery` subscribes to
  its own key (`useSyncExternalStore`), so a response re-renders only the components that read that key.
- **`STALE_MS = 5 minutes`.** Mounting a hook with fresh data does not refetch. Older data is shown immediately and
  refetched in the background (`loading` is true during that, `data` stays — check `data` to tell first load from
  refresh).
- A request already in flight for a key is not duplicated.
- `refetch()` forces a reload. A forced reload while that key's request is still running is not dropped: the key loads
  again once the running request ends, since it may have started before the change being refreshed for. `store.load(key, fetcher, true)` does the same from outside the hook: after sending or
  marking read, `useMailRefresh` (`MessagesPage/mailActions.ts`) reloads every shown `conversations:` key (`refreshStartingWith`: each
  folder to as many pages as it shows) and the thread that way. `Sidebar` refetches `conversations:unread` every 60 s while the tab is visible, and when it becomes visible again.
- **When the cache starts over.** `DataProvider` sits inside the auth gate in `App.tsx`, so logging out empties it, and
  it is keyed on `` `${source}:${baseUrl}` ``, so switching between token and extension, or to another Canvas address,
  starts an empty cache. New captured data does not: `dataVersion` changes, `RefreshOnNewData` calls
  `store.refreshAll()`, which marks every key stale and then reloads the ones on screen in place (old data stays
  visible, forms keep their state). Everything is marked first so that a reload reading another key through `ensure`
  gets that key fresh, not its old copy. A key told to refresh while its request is running is loaded again once that
  request ends. `refreshStartingWith(...prefixes)` and `refreshMatching(test)` do the same for some keys only.
- **Between visits** (token mode, `lib/savedData.ts`): what arrives for courses, work, grades, pages, announcements,
  discussion lists and the calendar (`isKept`) is also written to IndexedDB, sealed with the token's keys, about 1.5 s
  later. When a screen asks for a key with no data, the copy is read and shown while the request runs (`restore`); it
  counts as old (`fetchedAt: 0`), so it never saves a request and `ensure` never returns it. A new key is not kept
  unless it is added to `KEPT`; keep messages, people and quiz questions out. A value JSON would change (a Set, a Map, a
  Date) is skipped, and `isCut` survives. Seen on the school's Canvas, Dec 20, 2026: All assignments was drawn 0.9 s
  after a reload, against 2.2 to 4.7 s without the copy.
- **After submitting**, `useAfterSubmit` (`hooks/useAfterSubmit.ts`) refreshes every key the new submission changes
  (`changedBySubmit`: the submission and its history, the assignment, the course's and the cross-course assignment
  lists, the grades groups, the planner's items and scores, missing work and the modules), so no list says "To do" for the
  next five minutes.
- Inside a fetcher, `store.ensure(key, fetcher)` reuses another query's fresh or in-flight data (it returns a promise that
  rejects on failure), and `store.prime(key, data)` fills a slot from a response that already carries it. `usePages`
  uses both: discovery shares the `modules:<id>` request, and each page lands in `page:<id>:<slug>`, so the module rows
  on the Pages tab never fetch a page again. All assignments and the Calendar read Canvas's planner with a token
  (`useDatedWork`: one list for every course, at most 92 days a request), and each course through `assignments:<id>` where the planner
  says too little (undated work, a course it can't tell about, a school that refuses it, extension mode), so that copy is
  shared with the course's Assignments tab. With a token, `useCourses`
  primes `course:<id>` for every course in the list (the same record as `getCourse`: same `include[]`), so a course page's
  header is there at once and the tab's own requests go out without waiting for it (`CourseLayout` renders its tab only
  once the course is in). Not in extension mode, where the list is built from other captures. Use the same key **and**
  fetcher as the hook that owns the key.
- **Cache keys in use:** `courses`, `course:<id>`, `assignments:<id>`, `assignments:all:undated:<id,id,…>` (`undatedWork:none` until asked), `gradedScores` (`gradedScores:none` with nothing to look up),
  `assignment:<cid>:<aid>`, `submission:<cid>:<aid>`, `modules:<id>`, `moduleItems:<cid>:<mid>`, `page:<id>:<slug>`,
  `pages:<id>`, `files:<id>`, `assignmentGroups:<id>`, `assignmentGroups:<id>:period:<pid>`, `gradingPeriods:<id>` (`gradingPeriods:none` when the course says it has none), `periodGrades:<id>:<pid>` (`periodGrades:none`), `upcoming`, `announcements:<id>`, `discussions:<id>`,
  `topicReplies:<id>:<topicId>:<last_reply_at>` (a newer reply in the list makes them load again),
  `discussionTopic:<context>:<topicId>` (a group's topic; a course's topic opened before its list is in; `discussionTopic:none` when off),
  `submissionHistory:<cid>:<aid>`, `peerReviews:<aid>`, `rubricSelf:<aid>`, `rubricAssessments:<submissionId>`, `masteryPaths:<cid>:<mid>`,
  `pageRevisions:<context>:<slug>`, `pageRevision:<context>:<slug>:<id>` (`…:none` without a token), `courseNotifications`
  (`courseNotifications:none` without a token),
  `classmateSubmission:<cid>:<aid>:<user-id|anonymous-id>`, `quizResult:<cid>:<quizId>:<attempt>`
  (each `…:none` when off), `conversations:inbox`, `conversations:sent`, `conversation:<id>`, `conversations:unread`,
  `commentThreads` (the Submission comments folder), `conversations:<scope>|<filter>` (other folders and filtered lists, `conversationsKey`), `canvasAccount`, `canvasRegion`, `canvasContacts`, `canvasTokens`, `inboxSettings` (`inboxSettings:none` without a token), `mentionable:<topicId>:<text>` (`mentionable:none` while no @ is being typed), `avatars`,
  `emailChannels`, `notificationPrefs:<channelId>`, `people:<id>`, `people:<id>:everyone`, `people-search:<id>:<term>`
  (`people-search:none` under two characters), `recipients:<id>` (`recipients:none` before a course is chosen),
  `calendarEvents:<codes>:<start>:<end>`, `plannerItems:<start>:<end>`, `plannerItems:work:<id,id,…>:<start>:<end>`, `plannerNotes:<start>:<end>`, `activity`,
  `activity:summary`, `accountNotifications`, `appointmentGroups`.
  Courses and groups: `groups`, `group:<id>`, `groupAnnouncements:<id>`, `groupDiscussions:<id>`, `groupPages:<id>`,
  `groupFiles:<id>`, `groupMembers:<id>` (`groupPart:none` for a section the group's menu leaves out), `courses:completed`, `courses:invited_or_pending` (`courses:none`
  until asked), `catalogue:"<search>"` (the search quoted, so none looks like another key; `catalogue:none` until
  asked), `catalogueAny`, `epubCourses`, `helpLinks` (`catalogueAny:none`, `epubCourses:none`, `helpLinks:none` without a token),
  `outcomeHistory:<courseId>:<userId>:<outcomeId>` (`outcomeHistory:none` until opened), `favorites`, `personProfile:<id>` (`personProfile:none`), `myFolder:<id>` / `myFolder:root` (`myFolder:none` without a token), `folder:courses/<id>:<folderId|root>` (a course's folder view), `fileQuota`, `myFolders:all` (each `…:none` without a token).
- Upgrade path (noted in the code): replace `DataContext` with TanStack Query or Zustand; `useQuery`'s signature can
  stay.
