import { describe, expect, it } from 'vitest';
import { historyRows } from './SettingsHistory';

describe('historyRows', () => {
  const base = 'https://school.test';
  it('puts both records in one list, newest first, opening Canvas visits in Courseline where it can', () => {
    const rows = historyRows(
      [
        { asset_code: 'assignment_7', asset_name: 'Lab report', context_name: 'Biology', visited_url: `${base}/courses/1/assignments/7`, visited_at: '2026-12-03T10:00:00Z' },
        { asset_code: 'assignment_7', asset_name: 'Lab report', context_name: 'Biology', visited_url: `${base}/courses/1/assignments/7`, visited_at: '2026-12-01T10:00:00Z' },
        { asset_code: 'collaboration_2', asset_name: null, asset_readable_category: 'Collaboration', visited_url: `${base}/courses/1/collaborations/2`, visited_at: '2026-12-02T10:00:00Z' },
      ],
      [{ path: '/groups/3', title: 'Lab team', at: '2026-12-02T12:00:00Z' }],
      base,
    );
    expect(rows.map((r) => [r.title, r.where, r.to, !!r.external])).toEqual([
      ['Lab report', 'canvas', '/courses/1/assignments/7', false],
      ['Lab team', 'courseline', '/groups/3', false],
      ['Collaboration', 'canvas', `${base}/courses/1/collaborations/2`, true],
    ]);
  });

  it('lists a screen opened in both Canvas and Courseline once, at its newest visit', () => {
    const rows = historyRows(
      [{ asset_code: 'course_1', asset_name: 'Course Grades', context_name: 'Biology', visited_url: `${base}/courses/1/grades`, visited_at: '2026-12-01T10:00:00Z' }],
      [{ path: '/courses/1/grades', title: 'Grades', context: 'Biology', at: '2026-12-02T10:00:00Z' }],
      base,
    );
    expect(rows.map((r) => [r.title, r.where])).toEqual([['Grades', 'courseline']]);
  });
});
