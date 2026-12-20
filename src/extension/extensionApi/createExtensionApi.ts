// A CanvasApi (the same shape createCanvasApi returns) that answers from what the browser extension captured
// instead of calling Canvas. Pages and hooks do not know the difference.
//
// What the extension has is the JSON Canvas's own pages loaded, so: ids can be strings, some lists are missing until
// the student visits that page (or runs Sync now), and anything that needs to WRITE to Canvas, or fetch a file, is not
// possible without a token. Those calls reject with a plain explanation.
import { CanvasApiError } from '../../api/client';
import type { CanvasApi } from '../../api/canvas';
import type { Assignment, Conversation, CourseFile, MailScope, Module, Submission, UpcomingEvent } from '../../api/types';
import { t } from '../../i18n';
import { matchesMailFilter } from '../../lib/messages';
import { filesForExtension, sendMessage, type CapturedRecord, type Snapshot } from '../bridge';
import { ignoreIssues, looksLikeAssignmentOf, type IssueSink } from '../valueChecks';
import { createReaders } from './readers';
import { asArray, isObj, normalizeIds, type Obj } from './objects';
import { folderListings } from './dataset';
import { knownCourses, workingCourses } from './courses';
import { assignmentFromObjects, normalizeAssignmentDates, validRubric } from './assignments';
import { PEOPLE_COMPLETE, peopleFrom } from './people';
import { hiddenByCanvas, needsToken, notSynced } from './errors';

export function createExtensionApi(fullSnapshot: Snapshot, onIssue: IssueSink = ignoreIssues): CanvasApi {
  const { snapshot, ds, objectsWithId, groupsOf, assignmentsOf, courseWithGrade, modulesOf, topicsOf, pagesOf, mail, profile, hidden, courseNavKnown, sectionName } = createReaders(fullSnapshot, onIssue);

  const api: CanvasApi = {
    getProfile: async () => profile('self'),

    // Every current course, so Settings can list all of them to choose from; screens narrow it with the app's filter.
    // Sorted by name, as the API's /courses answers.
    getCourses: async () =>
      knownCourses(snapshot)
        .filter((c) => !c.concluded && c.name)
        .map(courseWithGrade)
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '')),

    getCourse: async (courseId) => {
      const summary = knownCourses(snapshot).find((c) => c.id === courseId);
      if (!summary) throw notSynced('This course');
      return courseWithGrade(summary);
    },

    // From the syllabus page (ENV.SYLLABUS_BODY, read by the extension), or a course record that carried it.
    getCourseSyllabus: async (courseId) => {
      const summary = knownCourses(snapshot).find((c) => c.id === courseId);
      if (!summary) throw notSynced('This course');
      const fromPage = ds.newest('syllabus', courseId)?.body;
      const fromCourse = ds.newestFirst('course', courseId).map((r) => (isObj(r.body) ? r.body.syllabus_body : undefined)).find((b) => typeof b === 'string');
      const body = isObj(fromPage) && typeof fromPage.syllabus_body === 'string' ? fromPage.syllabus_body : fromCourse;
      if (typeof body !== 'string') throw hidden(courseId, 'syllabus') ? hiddenByCanvas(sectionName.syllabus) : notSynced(t('The syllabus'));
      return { ...courseWithGrade(summary), syllabus_body: body };
    },

    // A course whose Assignments tab is hidden still shows the assignments its Grades page lists.
    getAssignments: async (courseId) => {
      const list = assignmentsOf(courseId);
      if (!list.length && hidden(courseId, 'assignments')) throw hiddenByCanvas(sectionName.assignments);
      return list;
    },

    getAssignmentGroups: async (courseId) => groupsOf(courseId),

    getModules: async (courseId) => {
      const list = modulesOf(courseId);
      if (!list.length && hidden(courseId, 'modules')) throw hiddenByCanvas(sectionName.modules);
      return list;
    },

    getModuleItems: async (courseId, moduleId) => modulesOf(courseId).find((m) => m.id === moduleId)?.items ?? [],

    getPages: async (courseId: number, _loadModules?: () => Promise<Module[]>) => pagesOf(courseId),

    getPage: async (courseId, url) => {
      const page = pagesOf(courseId).find((p) => p.url === url);
      if (!page) throw notSynced('This page');
      return page;
    },

    getFile: needsToken,
    markModuleItemRead: needsToken,
    // modules-links: marking done and the item sequence need a token.
    setModuleItemDone: needsToken,
    getModuleItemSequence: needsToken,
    downloadFile: needsToken,

    getAnnouncements: async (courseId) => {
      const topics = topicsOf(courseId);
      if (!topics.haveAnnouncements) throw hidden(courseId, 'announcements') ? hiddenByCanvas(sectionName.announcements) : notSynced('Announcements');
      return topics.announcements;
    },

    getDiscussions: async (courseId) => {
      const topics = topicsOf(courseId);
      if (!topics.haveDiscussions) throw hidden(courseId, 'discussions') ? hiddenByCanvas(sectionName.discussions) : notSynced('Discussions');
      return topics.discussions;
    },

    getCourseFiles: async (courseId): Promise<CourseFile[] | null> => {
      // The API's file list, or what the Files page loaded folder by folder (each file names its course). Captures
      // from before the extension knew the folder address are kind "other" with that route.
      const fromFolders = folderListings(snapshot.records)
        .flatMap((r) => asArray(r.body))
        .filter((f) => f.context_asset_string === `course_${courseId}` && typeof f.display_name === 'string' && typeof f.size === 'number');
      const has = ds.of('files', courseId).length > 0 || fromFolders.length > 0;
      if (has) {
        const byId = new Map<number, CourseFile>();
        for (const f of normalizeIds([...fromFolders, ...ds.items('files', courseId)]) as unknown as CourseFile[]) byId.set(f.id, { ...byId.get(f.id), ...f });
        // Newest first, as the API is asked for them (sort=updated_at, order=desc).
        return [...byId.values()].sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
      }
      // The course menu shows a Files tab that was never opened: not synced. Otherwise (hidden, or the menu was never
      // seen) null, exactly as the API answers a hidden Files area; the screen then lists the files found in units.
      if (courseNavKnown(courseId) && !hidden(courseId, 'files')) throw notSynced('Files');
      return null;
    },

    getAssignment: async (courseId, assignmentId) => {
      const found = assignmentsOf(courseId).find((a) => a.id === assignmentId);
      // A visited assignment page carries the full description, which the lists do not: the API's detail (kind
      // assignment) where Canvas fetches it, or what the page drew on the server (kind assignmentPage) where it does not.
      const ofThis = (r: CapturedRecord) => isObj(r.body) && Number(normalizeIds(r.body).id) === assignmentId;
      const apiRec = ds.newestFirst('assignment', courseId).find(ofThis);
      const pageRec = ds.newestFirst('assignmentPage', courseId).find(ofThis);
      const apiBody = apiRec ? normalizeIds(apiRec.body as Obj) : undefined;
      const pageBody = pageRec ? normalizeIds(pageRec.body as Obj) : undefined;
      // The same assignment as it came back from a newer Canvas page (GraphQL), found by its id.
      // Ids are unique per kind only: objects that are something else (a user, a module, another course's assignment) are skipped.
      const scavenged = assignmentFromObjects(
        objectsWithId(assignmentId).filter((o) => (typeof o.name === 'string' || 'description' in o) && looksLikeAssignmentOf(o, courseId, assignmentId)),
      );
      if (!found && !apiRec && !pageRec && scavenged.name === undefined) throw notSynced('This assignment');
      const merged: Obj = { ...found, ...apiBody };
      if (pageRec && pageBody) {
        // Instructions and rubric: the page's when nothing else has them, or when it was read after the API's detail.
        const pageWins = (k: string) => merged[k] == null || !apiRec || pageRec.capturedAt > apiRec.capturedAt;
        if (typeof pageBody.description === 'string' && pageWins('description')) merged.description = pageBody.description;
        if (validRubric(pageBody.rubric) && pageWins('rubric')) merged.rubric = pageBody.rubric;
        // Title, points and link only fill gaps. The page never carries dates, so the Grades page's or API's due date stays.
        if (merged.name == null && typeof pageBody.name === 'string') merged.name = pageBody.name;
        if (merged.points_possible == null && typeof pageBody.points_possible === 'number') merged.points_possible = pageBody.points_possible;
        if (merged.html_url == null && typeof pageBody.html_url === 'string') merged.html_url = pageBody.html_url;
      }
      for (const [k, v] of Object.entries(scavenged)) if (merged[k] == null) merged[k] = v;
      // Instructions the extension did not keep because they hold a link that works without a login (a calendar feed
      // or a tool's sessionless launch): known to exist, and no later sync will bring them.
      const removed = [found, apiBody, pageBody].some((o) => isObj(o) && o.description_removed === true);
      if (typeof merged.description === 'string' && merged.description) delete merged.description_removed;
      else if (removed) merged.description_removed = true;
      // No source said what the instructions are (not even "none"): the screen says they were not synced yet.
      const saysDescription = (o: unknown) => isObj(o) && (Object.prototype.hasOwnProperty.call(o, 'description') || o.description_removed === true);
      if (![found, apiBody, pageBody].some(saysDescription) && scavenged.description === undefined) merged.instructions_unknown = true;
      normalizeAssignmentDates(merged, courseId, onIssue);
      return merged as unknown as Assignment;
    },

    // Quiz results are never on a page the extension reads; they need the API.
    getQuizzes: needsToken,
    getCourseQuizzes: needsToken,
    getSubmittedFiles: needsToken,
    getHistoryPage: needsToken,
    getMissingSubmissions: needsToken,
    getGradedScores: needsToken,
    getAssignmentTeammates: needsToken,
    getCustomGradeStatuses: needsToken,
    updatePlannerNote: needsToken,
    getMyQuizSubmissions: needsToken,
    getQuizQuestionsForAttempt: needsToken,
    getQuizSubmissionQuestions: needsToken,
    // Taking a classic quiz writes to Canvas: token mode only.
    getQuiz: needsToken,
    startQuizAttempt: needsToken,
    getAttemptQuestions: needsToken,
    answerQuizQuestions: needsToken,
    flagQuizQuestion: needsToken,
    completeQuizAttempt: needsToken,
    getQuizTimeLeft: needsToken,
    uploadQuizFile: needsToken,

    getMySubmission: async (courseId, assignmentId) => {
      const detail = ds.newestFirst('submission', courseId).find((r) => Number(/\/assignments\/(\d+)\//.exec(r.url)?.[1]) === assignmentId);
      if (detail) return normalizeIds(detail.body) as unknown as Submission;
      const fromList = assignmentsOf(courseId).find((a) => a.id === assignmentId)?.submission;
      if (!fromList) throw notSynced('This submission');
      return fromList;
    },

    getConversations: async (scope: MailScope, filter: readonly string[] = []) => {
      // messages area: starred and archived are not in what the extension reads; unread is the captured inbox's.
      if (scope === 'starred' || scope === 'archived') return needsToken();
      const all = mail('all');
      if (!all.size) throw notSynced(t('Your inbox'));
      const me = profile('self').id;
      const folder: MailScope = scope === 'unread' ? 'inbox' : scope;
      return [...all.values()]
        .filter((e) => e.scopes.has(folder) || (folder === 'sent' && [...e.messages.values()].some((m) => m.author_id === me)))
        .filter((e) => scope !== 'unread' || e.conversation.workflow_state === 'unread')
        .filter((e) => matchesMailFilter(e.conversation, filter))
        .map((e) => e.conversation)
        .sort((a, b) => String(b.last_message_at ?? '').localeCompare(String(a.last_message_at ?? '')));
    },

    getConversation: async (id: number) => {
      const e = mail('all').get(id);
      if (!e) throw notSynced(t('This conversation'));
      return { ...e.conversation, messages: [...e.messages.values()].sort((a, b) => b.created_at.localeCompare(a.created_at)) };
    },

    // The extension version leaves read state to Canvas (its threads are read without marking anything read).
    markConversationRead: async (id: number) => ({ id }) as unknown as Conversation,

    // messages area: thread actions change Canvas's own state, which the extension leaves alone.
    updateConversation: needsToken,
    deleteConversation: needsToken,

    getUnreadCount: async () => [...mail('all').values()].filter((e) => e.scopes.has('inbox') && e.conversation.workflow_state === 'unread').length,

    // Sent through the extension, from a Canvas tab it opens in the background (the click on Send is required).
    replyToConversation: async (id: number, body: string, files: File[] = []) => {
      const sent = await sendMessage({ kind: 'reply', conversationId: id, body, ...(files.length ? { files: await filesForExtension(files) } : {}) });
      if (!sent.ok) throw new CanvasApiError(sent.error, 0, 'unknown');
      return sent.result as Conversation;
    },

    createConversation: async (m) => {
      const files = m.files?.length ? { files: await filesForExtension(m.files) } : {};
      const sent = await sendMessage({ kind: 'new', recipients: m.recipients, subject: m.subject, body: m.body, contextCode: m.contextCode, ...files });
      if (!sent.ok) throw new CanvasApiError(sent.error, 0, 'unknown');
      return (Array.isArray(sent.result) ? sent.result : [sent.result]) as Conversation[];
    },

    // From the People page the extension saw (identifying fields are never kept, so no email or student id).
    // Whoever Canvas's People page loaded, unless the student had the extension read the whole list ("Load everyone",
    // which leaves a PEOPLE_COMPLETE record): Canvas's page loads its list in batches as it is scrolled, so a big
    // class is usually cut short. `everyone` cannot be asked of captured data; the People tab asks the extension.
    getCoursePeople: async (courseId: number) => {
      const found = peopleFrom(snapshot.records, courseId);
      if (!found.length && hidden(courseId, 'people')) throw hiddenByCanvas(sectionName.people);
      const rank = { teacher: 0, ta: 1, student: 2 } as Record<string, number>;
      const people = [...found].sort((a, b) => (rank[a.role ?? 'student'] ?? 2) - (rank[b.role ?? 'student'] ?? 2) || a.name.localeCompare(b.name));
      return { people, complete: !!ds.newest(PEOPLE_COMPLETE, courseId), more: false };
    },

    // New message reads the captured class list (getCourseRecipients) instead: it is only as big as Canvas's People
    // page loaded.
    getCourseStaff: needsToken,
    getCourseTabs: needsToken,
    // Course tabs (outcomes, conferences, collaborations): token only.
    getOutcomeResults: needsToken,
    getOutcomeHistory: needsToken,
    getConferences: needsToken,
    getCollaborations: needsToken,
    findClassmates: needsToken,
    searchCoursePeople: needsToken,

    getCourseRecipients: async (courseId: number) => {
      const found = peopleFrom(snapshot.records, courseId);
      if (!found.length && hidden(courseId, 'people')) throw hiddenByCanvas(sectionName.people);
      return found;
    },

    postSubmissionComment: needsToken,
    // Canvas's read state of submissions is not in what the extension captures, and marking things read is a write:
    // the app keeps its own record instead (lib/feedback.ts, lib/seen.ts).
    getSubmissionReadStates: needsToken,
    markSubmissionRead: needsToken,
    markTopicRead: needsToken,
    getTopicReplies: needsToken,
    markRepliesRead: needsToken,
    postReply: needsToken,
    getMentionable: needsToken,
    getCommentThreads: needsToken,
    // discussions: starting one, editing replies, likes, checkpoints, subscriptions, groups
    getDiscussionTopic: needsToken,
    canStartDiscussion: needsToken,
    createDiscussion: needsToken,
    updateDiscussion: needsToken,
    deleteDiscussion: needsToken,
    editReply: needsToken,
    getCourseNotifications: needsToken,
    setCourseNotifications: needsToken,
    getCanvasCourseStyles: needsToken,
    setCanvasNickname: needsToken,
    setCanvasCourseColor: needsToken,
    setCanvasCourseOrder: needsToken,
    joinGroup: needsToken,
    createGroup: needsToken,
    inviteToGroup: needsToken,
    searchCatalogue: needsToken,
    getEpubCourses: needsToken,
    startEpubExport: needsToken,
    getEpubExport: needsToken,
    leaveGroup: needsToken,
    uploadGroupFile: needsToken,
    addRecipients: needsToken,
    markAllConversationsRead: needsToken,
    deleteReply: needsToken,
    rateReply: needsToken,
    markReplyUnread: needsToken,
    setTopicSubscribed: needsToken,
    getDiscussionCheckpoints: needsToken,
    uploadSubmissionFile: needsToken,
    uploadEditorFile: needsToken,
    submitAssignment: needsToken,
    // Grades area: grading periods are not in what the extension captures (the Grades page then shows every assignment).
    getGradingPeriods: needsToken,
    getPeriodGrades: needsToken,
    // Grades area: letter grading schemes are not captured (the app falls back to Canvas's letters and default scheme).
    getGradingStandard: needsToken,

    // calendar-dashboard: token only (the app checks source === 'token' before calling these).
    getCalendarEvents: needsToken,
    getUndatedEvents: needsToken,
    createPersonalEvent: needsToken,
    updatePersonalEvent: needsToken,
    deleteCalendarEvent: needsToken,
    getCalendarFeed: needsToken,
    getAppointmentGroups: needsToken,
    reserveSlot: needsToken,
    getPlannerItems: needsToken,
    getPlannerItemsOf: needsToken,
    getPlannerNotes: needsToken,
    createPlannerNote: needsToken,
    deletePlannerNote: needsToken,
    setPlannerDone: needsToken,
    getActivityStream: needsToken,
    getActivitySummary: needsToken,
    getAccountNotifications: needsToken,
    dismissAccountNotification: needsToken,

    // --- account-search: the Canvas profile, notifications, ePortfolios and Smart Search need a token ---
    getCanvasAccount: needsToken,
    updateCanvasProfile: needsToken,
    getRegion: needsToken,
    setRegion: needsToken,
    getContacts: needsToken,
    addContact: needsToken,
    removeContact: needsToken,
    getTokens: needsToken,
    deleteToken: needsToken,
    getInboxSettings: needsToken,
    saveInboxSettings: needsToken,
    getAvatarOptions: needsToken,
    setAvatar: needsToken,
    uploadAvatar: needsToken,
    getNotificationChannels: needsToken,
    getNotificationPreferences: needsToken,
    setNotificationCategory: needsToken,
    getEPortfolios: needsToken,
    getHelpLinks: needsToken,
    smartSearch: needsToken,

    // Courses and groups: token only.
    getMyGroups: needsToken,
    getGroup: needsToken,
    getGroupAnnouncements: needsToken,
    getGroupDiscussions: needsToken,
    getGroupPages: needsToken,
    getGroupFiles: needsToken,
    getGroupMembers: needsToken,
    getCourseGroups: needsToken,
    getOtherCourses: needsToken,
    answerInvitation: needsToken,
    getFavoriteCourseIds: needsToken,
    setFavoriteCourse: needsToken,
    getPersonProfile: needsToken,
    getRootFolder: needsToken,
    getFolder: needsToken,
    getSubfolders: needsToken,
    getFolderFiles: needsToken,
    getFileQuota: needsToken,
    createPage: needsToken,
    updatePage: needsToken,
    deletePage: needsToken,
    getPageRevisions: needsToken,
    getPageRevision: needsToken,
    revertPage: needsToken,
    getAllFolders: needsToken,
    uploadToFolder: needsToken,
    updateFile: needsToken,
    deleteFile: needsToken,
    createFolder: needsToken,
    updateFolder: needsToken,
    deleteFolder: needsToken,
    // gaps/assignments
    getPeerReviewTasks: needsToken,
    getRubricSelfAssessment: needsToken,
    getRubricAssessments: needsToken,
    getMasteryPaths: needsToken,
    selectMasteryPath: needsToken,
    assessWithRubric: needsToken,
    getClassmateSubmission: needsToken,
    postPeerReviewComment: needsToken,
    uploadSubmissionCommentFile: needsToken,

    // The same window as the API's /users/self/upcoming_events: due from now to a week from now.
    getUpcoming: async (): Promise<UpcomingEvent[]> => {
      const now = Date.now();
      const until = now + 7 * 24 * 3600e3;
      const out: UpcomingEvent[] = [];
      for (const c of workingCourses(snapshot)) {
        for (const a of assignmentsOf(c.id)) {
          const due = a.due_at ? new Date(a.due_at).getTime() : NaN;
          if (!(due >= now && due <= until)) continue;
          if (a.submission && ['submitted', 'graded', 'pending_review'].includes(a.submission.workflow_state)) continue;
          out.push({ id: `assignment_${a.id}`, title: a.name, type: 'assignment', html_url: a.html_url, start_at: a.due_at, end_at: a.due_at, context_code: `course_${c.id}`, assignment: a });
        }
      }
      return out.sort((x, y) => (x.start_at ?? '').localeCompare(y.start_at ?? ''));
    },
  };
  return api;
}
