// A small fake Canvas: one course (Biology) with three assignments, a unit, a page, files, people and a discussion.
// The app's smoke test (App.test.tsx) answers from it, and so does the visual check (visual/), in a browser: it must
// not import anything from the test runner.

export const graded = (score: number, gradedAt: string) => ({ workflow_state: 'graded', score, grade: String(score), graded_at: gradedAt, submitted_at: gradedAt });
export const enrollment = { type: 'student', enrollment_state: 'active', computed_current_score: 85, computed_current_grade: 'B' };
export const course = { id: 1, name: 'Biology', course_code: 'BIO101', term: { id: 1, name: 'Fall' }, enrollments: [enrollment] };
export const lab = {
  id: 5,
  course_id: 1,
  name: 'Lab report',
  due_at: '2026-09-20T23:59:00Z',
  points_possible: 10,
  html_url: 'https://school.test/courses/1/assignments/5',
  submission_types: ['online_upload'],
  description: '<p>Write it up using <a href="/courses/1/files/77">rubric.pdf</a>.</p>',
  submission: graded(8, '2026-09-22T10:00:00Z'),
};
export const quiz = { ...lab, id: 7, name: 'Quiz 1', description: '', submission: graded(9, '2026-09-25T10:00:00Z') };
export const essay = { ...lab, id: 6, name: 'Essay', due_at: null, points_possible: 20, description: '', submission: { workflow_state: 'unsubmitted' } };
export const syllabus = { page_id: 3, url: 'syllabus', title: 'Syllabus', body: '<p>Welcome to Bio</p>' };

export const routes: Record<string, unknown> = {
  '/api/v1/users/self/profile': { id: 42, name: 'Sam Student', short_name: 'Sam' },
  '/api/v1/courses': [course],
  '/api/v1/courses/1': { ...course, apply_assignment_group_weights: false },
  '/api/v1/users/self/upcoming_events': [{ id: 'assignment_6', title: 'Essay', type: 'assignment', html_url: '', start_at: null, end_at: null, context_code: 'course_1', assignment: essay }],
  '/api/v1/courses/1/assignments': [lab, quiz, essay],
  '/api/v1/courses/1/assignments/5': lab,
  '/api/v1/courses/1/assignments/5/submissions/self': { ...lab.submission, body: '<p>My lab</p>', submission_comments: [{ id: 1, author_id: 9, author_name: 'Prof', comment: 'Nice work', created_at: '2026-09-23T10:00:00Z' }] },
  '/api/v1/courses/1/assignment_groups': [{ id: 1, name: 'Labs', position: 1, group_weight: 0, assignments: [lab, quiz, essay] }],
  // The same address serves announcements (asked with only_announcements=true) and discussions: see the handler below.
  '/api/v1/courses/1/tabs': [
    { id: 'home', label: 'Home', type: 'internal', html_url: '/courses/1', position: 1 },
    { id: 'discussions', label: 'Discussions', type: 'internal', html_url: '/courses/1/discussion_topics', position: 2 },
  ],
  '/api/v1/courses/1/users': [{ id: 7, name: 'Prof Rivera', sortable_name: 'Rivera, Prof', enrollments: [{ type: 'TeacherEnrollment' }] }],
  '/api/v1/courses/1/discussion_topics': [{ id: 92, title: 'Week 2 questions', message: '<p>Ask here</p>', posted_at: '2026-10-02T10:00:00Z', discussion_subentry_count: 3, author: { display_name: 'Prof Rivera' } }],
  '/api/v1/courses/1/modules': [
    {
      id: 10,
      name: 'Week 1',
      position: 1,
      items_count: 2,
      items: [
        { id: 100, module_id: 10, position: 1, title: 'Slides.pdf', type: 'File', content_id: 77, content_details: { size: 2048 } },
        { id: 101, module_id: 10, position: 2, title: 'Syllabus', type: 'Page', page_url: 'syllabus' },
      ],
    },
  ],
  '/api/v1/courses/1/pages': [syllabus],
  '/api/v1/courses/1/pages/syllabus': syllabus,
  '/api/v1/courses/1/files': [
    { id: 77, display_name: 'Slides.pdf', filename: 'slides.pdf', url: 'https://school.test/files/77/download', size: 2048 },
    { id: 78, display_name: 'Extra.docx', filename: 'extra.docx', url: 'https://school.test/files/78/download', size: 4096 },
  ],
};

/** The course's announcements (a fresh list each time, so a test can change its own). */
export const fakeAnnouncements = () => [{ id: 91, title: 'Midterm moved', message: '<p>The midterm is now Friday.</p>', posted_at: '2026-10-01T10:00:00Z', is_announcement: true, author: { display_name: 'Prof Rivera' } }];

/** A request's Canvas path: the dev proxy (VITE_USE_DEV_PROXY in a local .env) puts every request under /canvas-proxy. */
export const canvasPath = (url: URL) => url.pathname.replace(/^\/canvas-proxy/, '');

/** The fake Canvas's answer to a GET, or undefined when it has none. */
export function fakeCanvasAnswer(url: URL): unknown {
  const path = canvasPath(url);
  if (path === '/api/v1/courses/1/discussion_topics' && url.searchParams.get('only_announcements') === 'true') return fakeAnnouncements();
  return path in routes ? routes[path] : undefined;
}
