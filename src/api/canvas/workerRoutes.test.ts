// @vitest-environment node
//
// Everything the app asks of Canvas, sent through the real proxy (proxy/worker.js) with the session cookie. The proxy
// passes on only what is on its list (ROUTES), so a call missing there would work on a local run and fail on
// courseline.app. This fails instead:
// - for a call the proxy refuses;
// - for a function of the API that is not called here (CALLS, also checked by the types);
// - for a path written in src/api that no call here has reached.
// Add the call here and its line in ROUTES; the proxy is then deployed before the app.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { json, type Handler } from '../../test/fakeFetch';
import { installHosted, PROXY, SCHOOL } from '../../test/hostedProxy';
import { hostedProxyPrefix } from '../client';
import { newSession, startSession } from '../session';
import { createCanvasApi, type CanvasApi } from './createCanvasApi';

afterEach(() => vi.unstubAllGlobals());

const file = () => new File(['x'], 'a.txt', { type: 'text/plain' });
const DAY = '2026-12-25T10:00:00Z';
const attempt = { submissionId: 5, attempt: 1, validationToken: 'v' };
const event = { title: 'T', start_at: DAY, end_at: DAY };
const group = { groupId: 9 };
const mail = { recipients: [3], subject: 'S', body: 'B' };
const inbox = { useSignature: true, signature: 'S', useOutOfOffice: false, outOfOfficeFirstDate: null, outOfOfficeLastDate: null, outOfOfficeSubject: null, outOfOfficeMessage: null };
const item = { plannable_type: 'assignment', plannable_id: 4 } as Parameters<CanvasApi['setPlannerDone']>[0];

/** Each function of the API with the arguments that lead to different paths. */
const CALLS: { [K in keyof CanvasApi]: Parameters<CanvasApi[K]>[] } = {
  getQuiz: [[1, 2]],
  startQuizAttempt: [[1, 2], [1, 2, 'code']],
  getAttemptQuestions: [[5]],
  answerQuizQuestions: [[attempt, [{ id: 1, answer: 'x' }]]],
  flagQuizQuestion: [[attempt, 1, true], [attempt, 1, false]],
  completeQuizAttempt: [[1, 2, attempt]],
  getQuizTimeLeft: [[1, 2, 5]],
  uploadQuizFile: [[1, 2, file()]],
  getCalendarEvents: [[['course_1'], DAY, DAY]],
  getUndatedEvents: [[['course_1']]],
  createPersonalEvent: [[42, event]],
  updatePersonalEvent: [[7, event], [7, event, 'all']],
  deleteCalendarEvent: [[7], [7, 'following']],
  getCalendarFeed: [[]],
  getAppointmentGroups: [[]],
  reserveSlot: [[7], [7, 9]],
  getPlannerItems: [[DAY, DAY]],
  getPlannerItemsOf: [[['course_1'], DAY, DAY]],
  getPlannerNotes: [[DAY, DAY]],
  createPlannerNote: [[{ title: 'T', todo_date: DAY }]],
  deletePlannerNote: [[8]],
  updatePlannerNote: [[8, { title: 'T' }]],
  setPlannerDone: [[item, true], [{ ...item, planner_override: { id: 6 } } as typeof item, false]],
  getActivityStream: [[]],
  getActivitySummary: [[]],
  getAccountNotifications: [[]],
  dismissAccountNotification: [[3]],
  getRegion: [[]],
  setRegion: [[{ time_zone: 'Europe/Madrid', locale: 'es' }]],
  getContacts: [[]],
  addContact: [['email', 'someone@school.test'], ['sms', '600000000']],
  removeContact: [[3]],
  getTokens: [[]],
  deleteToken: [[3]],
  getInboxSettings: [[]],
  saveInboxSettings: [[inbox]],
  getCanvasAccount: [[]],
  updateCanvasProfile: [[{ name: 'N', short_name: 'n', bio: 'b', pronouns: 'p' }]],
  getAvatarOptions: [[]],
  setAvatar: [['picture']],
  uploadAvatar: [[file()]],
  getNotificationChannels: [[]],
  getNotificationPreferences: [[3]],
  setNotificationCategory: [[3, 'due_date', 'daily']],
  getCourseNotifications: [[42, [1, 2]]],
  setCourseNotifications: [[1, false]],
  getCanvasCourseStyles: [[]],
  setCanvasNickname: [[1, 'Bio'], [1, '']],
  setCanvasCourseColor: [[1, '#123456']],
  setCanvasCourseOrder: [[[1, 2]]],
  getHistoryPage: [[], [`${hostedProxyPrefix(SCHOOL, PROXY)}/api/v1/users/self/history?page=2`]],
  getEPortfolios: [[]],
  getHelpLinks: [[]],
  smartSearch: [[1, 'cells; and more']],
  markTopicRead: [[1, 2]],
  postReply: [[1, 2, 'hi'], [group, 2, 'hi', { parentId: 3 }], [1, 2, 'hi', { file: file() }], [1, 2, 'hi', { parentId: 3, file: file() }]],
  getMentionable: [[2, 'an']],
  markRepliesRead: [[1, 2], [group, 2]],
  getAnnouncements: [[1]],
  getDiscussions: [[1]],
  getTopicReplies: [[1, 2], [group, 2], [1, 2, { anonymous: true }]],
  getDiscussionTopic: [[1, 2], [group, 2]],
  canStartDiscussion: [[1], [group]],
  createDiscussion: [[1, 'T', 'hi'], [group, 'T', 'how do I get an access_token?', file()]],
  updateDiscussion: [[1, 2, { title: 'T', message: 'M' }], [group, 2, { title: 'T', message: 'M' }]],
  deleteDiscussion: [[1, 2], [group, 2]],
  editReply: [[1, 2, 3, 'hi'], [group, 2, 3, 'hi']],
  deleteReply: [[1, 2, 3], [group, 2, 3]],
  rateReply: [[1, 2, 3, true], [group, 2, 3, false]],
  markReplyUnread: [[1, 2, 3], [group, 2, 3]],
  setTopicSubscribed: [[1, 2, true], [group, 2, false]],
  getDiscussionCheckpoints: [[1, 2]],
  getCoursePeople: [[1], [1, true]],
  searchCoursePeople: [[1, 'an']],
  getPersonProfile: [[43]],
  getConversations: [['inbox'], ['sent', ['course_1']]],
  getConversation: [[4]],
  markConversationRead: [[4]],
  updateConversation: [[4, { starred: true }]],
  deleteConversation: [[4]],
  getUnreadCount: [[]],
  replyToConversation: [[4, 'B'], [4, 'B', [file()]]],
  createConversation: [[mail], [{ ...mail, groups: [9], contextCode: 'course_1' }]],
  addRecipients: [[4, [3]]],
  getCourseStaff: [[1]],
  findClassmates: [[1, { term: 'an' }], [1, { userIds: [3] }]],
  getCommentThreads: [[42]],
  getCourseRecipients: [[1]],
  getModules: [[1]],
  getModuleItems: [[1, 2]],
  getPages: [[1], [2, async () => [{ id: 1, name: 'M', items: [{ id: 1, type: 'Page', page_url: 'week-1' }] }] as never]],
  getPage: [[1, 'week-1'], [1, 'año-1.5'], [1, encodeURIComponent('semana-ñ')]],
  createPage: [['courses/1', 'T', 'B'], ['groups/9', 'T', 'B']],
  updatePage: [['courses/1', 'week-1', 'B'], ['groups/9', 'semana-ñ', 'B']],
  deletePage: [['courses/1', 'week-1'], ['groups/9', 'week-1']],
  getPageRevisions: [['courses/1', 'week-1'], ['groups/9', 'week-1']],
  getPageRevision: [['courses/1', 'week-1', 2], ['groups/9', 'week-1', 2]],
  revertPage: [['courses/1', 'week-1', 2], ['groups/9', 'week-1', 2]],
  getFile: [[6], ['10~6']],
  markModuleItemRead: [[1, 2, 3]],
  getMasteryPaths: [[1, 2]],
  selectMasteryPath: [[1, 2, 3, 4]],
  downloadFile: [[`${SCHOOL}/files/6/download?download_frd=1&verifier=x`]],
  getCourseFiles: [[1]],
  setModuleItemDone: [[1, 2, 3, true], [1, 2, 3, false]],
  getModuleItemSequence: [[1, 'Page', 'week-1']],
  getRootFolder: [['users/self'], ['courses/1'], ['groups/9']],
  getFolder: [[5]],
  getSubfolders: [[5]],
  getFolderFiles: [[5]],
  getFileQuota: [[]],
  getAllFolders: [['users/self']],
  uploadToFolder: [[5, file()]],
  updateFile: [[6, { name: 'b.txt' }]],
  deleteFile: [[6]],
  createFolder: [[5, 'New']],
  updateFolder: [[5, { name: 'New' }]],
  deleteFolder: [[5]],
  getAssignments: [[1]],
  getAssignmentGroups: [[1], [1, 3]],
  getAssignment: [[1, 2]],
  getMySubmission: [[1, 2], [1, 2, { history: true }]],
  getQuizzes: [[1]],
  getMissingSubmissions: [[]],
  getGradedScores: [[]],
  getCourseQuizzes: [[1]],
  getMyQuizSubmissions: [[1, 2]],
  getQuizQuestionsForAttempt: [[1, 2, 5, 1]],
  getQuizSubmissionQuestions: [[5]],
  getSubmissionReadStates: [[1]],
  markSubmissionRead: [[1, 2, 42]],
  postSubmissionComment: [[1, 2, 42, 'hi'], [1, 2, 42, 'hi', [6], { group: true }]],
  getAssignmentTeammates: [[1, 2, 42]],
  uploadSubmissionFile: [[1, 2, file()]],
  uploadEditorFile: [[file()]],
  submitAssignment: [[1, 2, { submission_type: 'online_url', url: 'https://x.test/?a=1;b=2' }]],
  getUpcoming: [[]],
  getGradingPeriods: [[1]],
  getPeriodGrades: [[1, 3]],
  getGradingStandard: [[1, 3]],
  getSubmittedFiles: [[1]],
  getPeerReviewTasks: [[2]],
  getCustomGradeStatuses: [[1]],
  getRubricSelfAssessment: [[2]],
  getRubricAssessments: [[2]],
  assessWithRubric: [[1, 2, { userId: 43 }, 'peer_review', {}], [1, 2, { anonymousId: 'aB3dE' }, 'self_assessment', {}, 7]],
  getClassmateSubmission: [[1, 2, { userId: 43 }], [1, 2, { anonymousId: 'aB3dE' }]],
  postPeerReviewComment: [[1, 2, { userId: 43 }, 'hi'], [1, 2, { anonymousId: 'aB3dE' }, 'hi']],
  uploadSubmissionCommentFile: [[1, 2, 42, file()]],
  getProfile: [[]],
  getCourses: [[]],
  getCourse: [[1]],
  getCourseSyllabus: [[1]],
  getCourseTabs: [[1]],
  getOutcomeResults: [[1, 42]],
  getOutcomeHistory: [[1, 42, 3]],
  getConferences: [[1]],
  getCollaborations: [[1]],
  getMyGroups: [[]],
  getGroup: [[9]],
  getGroupAnnouncements: [[9]],
  getGroupDiscussions: [[9]],
  getGroupPages: [[9]],
  getGroupFiles: [[9]],
  getGroupMembers: [[9]],
  getCourseGroups: [[1]],
  joinGroup: [[9]],
  leaveGroup: [[9]],
  createGroup: [[{ name: 'G', join_level: 'invitation_only' }]],
  inviteToGroup: [[9, ['someone@school.test']]],
  uploadGroupFile: [[9, file()]],
  getOtherCourses: [['completed'], ['invited_or_pending']],
  answerInvitation: [[1, 3, true], [1, 3, false]],
  getFavoriteCourseIds: [[]],
  setFavoriteCourse: [[1, true], [1, false]],
  searchCatalogue: [['bio']],
  getEpubCourses: [[]],
  startEpubExport: [[1]],
  getEpubExport: [[1, 3]],
};

/**
 * A Canvas that answers enough for the calls made of several requests to go through all of them: an upload is taken by
 * the storage and confirmed at Canvas, and every list has a second page, at an address with the number for "self", as
 * Canvas writes some.
 */
const canvas: Handler = ({ url, init }) => {
  const path = url.pathname;
  if (url.host === 'storage.test') return new Response(null, { status: 201, headers: { Location: `${SCHOOL}/api/v1/files/6/create_success?uuid=u` } });
  if (path === '/api/graphql') return json({ data: {} });
  if (init?.method === 'POST' && path.endsWith('/files')) return json({ upload_url: 'https://storage.test/up', upload_params: { key: 'k' } });
  if (path.endsWith('/create_success')) return json({ id: 6 });
  if (path.endsWith('/modules')) return json([{ id: 2, name: 'M' }]);
  if (path === '/api/v1/users/self') return json({ id: 42 });
  if (path === '/api/v1/users/self/avatars') return json([{ type: 'attachment', id: 6, token: 't' }]);
  // One course hides its list of pages, so they are found one by one; in the other the list comes without their text.
  if (path === '/api/v1/courses/2/pages' || path.endsWith('/grading_standards/3')) return json({}, { status: 404 });
  if (path === '/api/v1/courses' && url.searchParams.get('enrollment_state')?.startsWith('invited')) return json([{ id: 1, name: 'Bio' }]);
  if (path.endsWith('/pages')) return json([{ page_id: 1, url: 'week-1' }]);
  const more = init?.method === 'GET' && !url.searchParams.has('page') && url.searchParams.has('per_page');
  const next = `${SCHOOL}${path.replace('/users/self', '/users/42')}?page=bookmark:abc&per_page=100`;
  return json([], more ? { headers: { 'Content-Type': 'application/json', Link: `<${next}>; rel="next"` } } : {});
};

/** The files of the API, without tests. */
const sources = readdirSync(__dirname).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));

/** The paths written in them, as patterns: `/courses/${id}/tabs` -> /^\/courses\/.+\/tabs$/. */
function writtenPaths(): Map<string, RegExp> {
  const out = new Map<string, RegExp>();
  for (const f of sources) {
    const text = readFileSync(join(__dirname, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
    const literals = [...text.matchAll(/'(\/[a-z][^'\s]*)'/g), ...text.matchAll(/`((?:\/|\$\{(?:path|base|contextPath\(context\))\}\/)(?:\$\{(?:[^{}`]|`[^`]*`|\{[^{}]*\})*\}|[^`$\s])*)`/g)];
    for (const [, literal] of literals) {
      const pattern = literal
        .replace(/\?.*$/, (q) => (q.includes('${') && !q.startsWith('?') ? q : ''))
        .split(/\$\{(?:[^{}`]|`[^`]*`|\{[^{}]*\})*\}?/)
        .map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*');
      out.set(`${f}: ${literal}`, new RegExp(`${pattern}$`));
    }
  }
  return out;
}

it('lets every call the app makes through, with its next pages, its uploads and its downloads', async () => {
  const h = installHosted(canvas);
  const session = newSession();
  await startSession(PROXY, SCHOOL, 'TOKEN', session);
  const api = createCanvasApi({ baseUrl: SCHOOL, session, proxyPrefix: hostedProxyPrefix(SCHOOL, PROXY) });
  expect(Object.keys(CALLS).sort()).toEqual(Object.keys(api).sort());

  const refused: string[] = [];
  for (const [name, runs] of Object.entries(CALLS) as [keyof CanvasApi, unknown[][]][]) {
    for (const args of runs) {
      const before = h.asked.length;
      // What Canvas answers here is not what each function expects: only the requests matter.
      await (api[name] as (...a: unknown[]) => Promise<unknown>)(...args).catch(() => undefined);
      const made = h.asked.slice(before);
      if (!made.length) refused.push(`${name}: asked nothing`);
      for (const r of made) if (r.status >= 400 && r.status !== 404) refused.push(`${name}: ${r.method} ${r.url.pathname}${r.url.search} ${r.status}`);
    }
  }
  expect(refused).toEqual([]);

  // Each reached Canvas with the token from the cookie, but the file downloads, which carry their own signature.
  const bare = h.canvas.filter((c) => c.url.origin === SCHOOL && c.headers.get('Authorization') !== 'Bearer TOKEN').map((c) => c.url.pathname);
  expect(bare).toEqual(['/files/6/download']);

  const paths = h.asked.map((r) => decodeURIComponent(r.url.pathname.replace(/^\/[^/]+\/api\/v1/, '')));
  const written = writtenPaths();
  expect(written.size).toBeGreaterThan(110);
  expect([...written].filter(([, pattern]) => !paths.some((p) => pattern.test(p))).map(([where]) => where)).toEqual([]);

  // And the list has nothing the app does not use.
  const list = /const ROUTES = `\n([^`]*)`/.exec(readFileSync(join(__dirname, '../../../proxy/worker.js'), 'utf8'))![1].trim().split('\n');
  const places: Record<string, string> = { id: '[\\d~]+', me: '(?:self|[\\d~]+)', in: '(?:courses|groups)/\\d+', slug: '[^/]+' };
  const unused = list.flatMap((line) => {
    const [methods, path] = line.split(' ');
    const pattern = new RegExp(`/api/v1${path.replace(/:(\w+)/g, (_, name: string) => places[name])}$`);
    return methods.split(',').filter((m) => !h.asked.some((r) => r.method === m && pattern.test(r.url.pathname))).map((m) => `${m} ${path}`);
  });
  expect(unused).toEqual([]);
}, 30_000);

it('is all there is: nothing outside src/api builds a Canvas API address', () => {
  const root = join(__dirname, '../../..');
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(root, dir))) {
      const path = `${dir}/${name}`;
      if (statSync(join(root, path)).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !/^src\/(api|extension|test)\//.test(path)) {
        const code = readFileSync(join(root, path), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
        if (/\/api\/(v1|graphql)/.test(code)) found.push(path);
      }
    }
  };
  walk('src');
  expect(found).toEqual([]);
});
