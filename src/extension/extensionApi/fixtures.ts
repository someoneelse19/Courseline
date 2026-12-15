// Captured records for the tests in this folder.
import type { CapturedRecord, Snapshot } from '../bridge';

export const T0 = Date.parse('2026-10-11T10:00:00Z');
export const rec = (kind: string, courseId: number | null, body: unknown, at = T0, url = `https://school.test/api/v1/${kind}`): CapturedRecord => ({
  kind,
  courseId,
  host: 'school.test',
  url,
  capturedAt: at,
  body,
});
export const snap = (records: CapturedRecord[], health: Snapshot['health'] = {}, appPinned: number[] | null = null): Snapshot => ({ records, health, appPinned, canvasHost: null, takenAt: T0 });

// Shapes as Canvas's own pages returned them: ids are strings.
export const card = (id: string, name: string) => ({ id, longName: name, assetString: `course_${id}` });
export const dueFuture = new Date(Date.now() + 5 * 86400e3).toISOString();
export const dueOld = '2020-01-01T00:00:00Z';
export const assignment = (id: string, name: string, due: string | null, extra: object = {}) => ({
  id,
  course_id: '1',
  assignment_group_id: '10',
  name,
  due_at: due,
  points_possible: 10,
  html_url: `https://school.test/courses/1/assignments/${id}`,
  submission_types: ['online_upload'],
  ...extra,
});
export const sub = (assignmentId: string, extra: object = {}) => ({ id: `s${assignmentId}`, assignment_id: assignmentId, workflow_state: 'unsubmitted', score: null, ...extra });

export const base = [
  rec('dashboardCards', null, [card('1', 'Biology'), card('2', 'History')]),
  rec('course', 1, { id: 1, name: 'Biology', apply_assignment_group_weights: false, enrollments: [{ type: 'student', enrollment_state: 'active', user_id: 42 }] }),
  rec('assignmentGroups', 1, [
    { id: '10', name: 'Labs', position: 1, group_weight: 0, assignments: [assignment('5', 'Lab report', dueOld), assignment('6', 'Essay', dueFuture), assignment('7', 'Quiz', dueFuture)] },
  ]),
  rec('courseSubmissions', 1, [
    sub('5', { workflow_state: 'graded', score: 8, graded_at: '2026-09-22T10:00:00Z' }),
    sub('6'),
    sub('7', { workflow_state: 'submitted', submitted_at: '2026-10-10T10:00:00Z' }),
  ]),
];
