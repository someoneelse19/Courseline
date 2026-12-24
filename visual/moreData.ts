// What `npm run visual -- --dropdowns` adds to the fake Canvas (fakeBrowser.ts), for an address with `?more`: enough of
// everything for each of the app's dropdowns to be there (grading periods, two attempts, a rubric filled in by three
// people, sign-ups for groups, nested folders…), with some long names. `?more=letters`: a course that shows letters only.
import { course, essay, graded, lab, quiz } from '../src/test/fakeCanvas';

const LONG = 'Introduction to Cell Biology, Genetics and Biochemistry for Health Sciences (Group B)';
const second = { ...course, id: 2, name: LONG, course_code: 'BIO204' };
const attempt = (n: number, at: string) => ({ ...graded(6 + n, at), id: 70, attempt: n, submission_type: 'online_text_entry', body: `<p>My lab, draft ${n}</p>` });
const criterion = { id: '_a', description: 'Argument', points: 4, ratings: [{ id: 'a4', description: 'Strong', points: 4 }, { id: 'a0', description: 'Weak', points: 0 }] };
const labWithRubric = { ...lab, rubric: [criterion], submission: attempt(2, '2026-09-22T10:00:00Z') };
const work = [labWithRubric, quiz, essay];
const folder = (id: number, name: string, parent: number | null, full: string) => ({ id, name, full_name: full, parent_folder_id: parent, files_count: 1, folders_count: 0, context_type: 'User' });
const ROOT = folder(1, 'my files', null, 'my files');
const folders = [
  folder(2, 'Photos', 1, 'my files/Photos'),
  folder(3, 'Biology', 1, 'my files/Biology'),
  folder(4, 'Lab reports and drafts from the first term', 3, 'my files/Biology/Lab reports and drafts from the first term'),
];
const preference = (category: string, frequency: string) => ({ notification: category, category, frequency });
const slot = { id: 801, title: 'Project talks', start_at: '2026-10-08T09:00:00Z', end_at: '2026-10-08T09:30:00Z', available_slots: 1, context_code: 'course_1', workflow_state: 'active' };
const POST =
  '<p>Please read chapters three and four before Thursday.</p><p>Bring the lab notebook, and write down two things that surprised you: everyone keeps some time at the end to talk about them in small groups.</p>';
const topic = (id: number, title: string) => ({ id, title, message: POST, posted_at: `2026-10-0${id - 91}T10:00:00Z`, discussion_subentry_count: 3, unread_count: 1, read_state: 'read', author: { display_name: 'Prof Rivera' } });
const person = (id: number, name: string) => ({ id, name });
/** A course that is a community (lib/communities.ts tells by the name). */
const library = { ...course, id: 3, name: 'Library and study spaces (COM_LIB)', course_code: 'COM_LIB', enrollments: [] };

export const more: Record<string, unknown> = {
  '/api/v1/courses': [course, second, library],
  '/api/v1/courses/2/assignment_groups': [],
  '/api/v1/planner_notes': [],
  '/api/v1/courses/1/grading_periods': {
    grading_periods: [
      { id: 1, title: 'First term', start_date: '2026-09-01T00:00:00Z', end_date: '2026-12-20T00:00:00Z', is_closed: false },
      { id: 2, title: 'Second term, with the project and the final exam', start_date: '2027-01-08T00:00:00Z', end_date: '2027-05-30T00:00:00Z', is_closed: true },
    ],
  },
  '/api/v1/courses/1/assignments': work,
  '/api/v1/courses/1/assignments/5': labWithRubric,
  '/api/v1/courses/1/assignment_groups': [{ id: 1, name: 'Labs', position: 1, group_weight: 0, assignments: work }],
  '/api/v1/courses/1/assignments/5/submissions/self': {
    ...attempt(2, '2026-09-22T10:00:00Z'),
    rubric_assessment: { _a: { points: 4, rating_id: 'a4' } },
    submission_history: [attempt(1, '2026-09-18T10:00:00Z'), attempt(2, '2026-09-22T10:00:00Z')],
  },
  '/api/v1/users/self/groups': [
    { id: 7, name: 'Lab team', course_id: 1, context_type: 'Course', members_count: 4, group_category_id: 5 },
    { id: 8, name: 'Project team: how plants make and store energy', course_id: 1, context_type: 'Course', members_count: 3, group_category_id: 5 },
  ],
  '/api/v1/appointment_groups': [{ id: 80, title: 'Project talks', participant_type: 'Group', sub_context_codes: ['group_category_5'], context_codes: ['course_1'], appointments: [slot], reserved_times: [] }],
  '/api/v1/folders/1': ROOT,
  '/api/v1/users/self/folders/root': ROOT,
  '/api/v1/folders/1/folders': folders.slice(0, 2),
  '/api/v1/folders/1/files': [{ id: 77, display_name: 'Notes.pdf', filename: 'notes.pdf', url: 'https://school.test/files/77/download', size: 2048 }],
  '/api/v1/users/self/folders': [ROOT, ...folders],
  '/api/v1/users/self/communication_channels': [
    { id: 1, type: 'email', address: 'sam@school.test', workflow_state: 'active', position: 1 },
    { id: 3, type: 'push', address: 'For All Devices', workflow_state: 'active', position: 2 },
  ],
  '/api/v1/users/self/communication_channels/1/notification_preferences': { notification_preferences: [preference('due_date', 'daily'), preference('grading', 'immediately'), { ...preference('grading', 'weekly'), notification: 'other' }] },
  '/api/v1/users/self/communication_channels/3/notification_preferences': { notification_preferences: [preference('due_date', 'never'), preference('grading', 'weekly')] },
  '/api/v1/groups/7': { id: 7, name: 'Lab team', course_id: 1, context_type: 'Course', members_count: 4, join_level: 'invitation_only', permissions: { create_discussion_topic: true, join: true } },
  '/api/v1/groups/7/permissions': { create_discussion_topic: true },
  '/api/v1/groups/7/tabs': ['announcements', 'discussions', 'pages', 'files', 'people'].map((id) => ({ id, label: id, type: 'internal', html_url: `/groups/7/${id}` })),
  '/api/v1/groups/7/discussion_topics': [topic(92, 'Who brings the slides?'), topic(93, 'Meeting on Friday')],
  '/api/v1/groups/7/pages': [{ page_id: 4, url: 'plan', title: 'Our plan', body: '<p>First the introduction.</p>', front_page: true }, { page_id: 5, url: 'sources', title: 'Sources', body: '<p>Two books.</p>' }],
  '/api/v1/groups/7/files': [{ id: 78, display_name: 'Slides.pdf', filename: 'slides.pdf', url: 'https://school.test/files/78/download', size: 4096 }],
  '/api/v1/courses/1/discussion_topics': [topic(92, 'Week 2 questions'), topic(93, 'Lab groups'), topic(94, 'Exam dates'), topic(95, 'Introduce yourself')],
  // What the group announces and who is in it, and a community.
  '/api/v1/groups/7/discussion_topics?announcements': [{ ...topic(100, 'We meet on Thursday at 17:00'), discussion_subentry_count: 0, unread_count: 0 }],
  '/api/v1/groups/7/users': [person(42, 'Sam Student'), person(5, 'Ana Pérez'), person(6, 'Andrés Gil'), person(8, 'Lucía Ortega')],
  '/api/v1/courses/3': library,
  '/api/v1/courses/3/discussion_topics': [topic(98, 'Longer opening hours in the exam weeks'), topic(99, 'What should we buy next?')],
  '/api/v1/courses/3/discussion_topics?announcements': [{ ...topic(93, 'New study rooms on the second floor'), read_state: 'unread', discussion_subentry_count: 0, unread_count: 0 }],
  '/api/v1/courses/3/pages': [{ page_id: 32, url: 'welcome', title: 'Welcome to the library', body: '<p>Open every day from 8 to 21.</p>', front_page: true }],
  '/api/v1/courses/3/modules': [],
  '/api/v1/courses/3/files': [],
  '/api/v1/courses/3/assignments': [],
};
/** `?more=empty`: a course, groups and communities with nothing in them. */
export const empty: Record<string, unknown> = {
  '/api/v1/courses/1/assignments': [],
  '/api/v1/courses/1/modules': [],
  '/api/v1/courses/1/pages': [],
  '/api/v1/courses/1/files': [],
  '/api/v1/courses/1/users': [],
  '/api/v1/courses/1/discussion_topics': [],
  '/api/v1/courses/1/discussion_topics?announcements': [],
  '/api/v1/users/self/groups': [],
};
export const letters: Record<string, unknown> = {
  ...more,
  '/api/v1/courses': [{ ...course, restrict_quantitative_data: true }],
  '/api/v1/courses/1': { ...course, apply_assignment_group_weights: false, restrict_quantitative_data: true },
};

/** GraphQL: the rubric filled in by the student and a classmate as well. */
export function moreGraphql(body: string): unknown {
  if (!body.includes('query CourselineRubricAssessments')) return undefined;
  const filled = (id: string, assessmentType: string, assessor: string | null) => ({ _id: id, assessmentType, assessor: assessor && { _id: assessor }, assessmentRatings: [{ points: 4, comments: null, description: 'Strong', criterion: { _id: '_a' } }] });
  return { legacyNode: { rubricAssessmentsConnection: { nodes: [filled('40', 'self_assessment', '42'), filled('41', 'peer_review', null)] } } };
}
