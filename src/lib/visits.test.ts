import { beforeEach, describe, expect, it } from 'vitest';
import { clearVisits, loadVisits, recordVisit, VISITS_KEEP_MS, VISITS_MAX } from './visits';
import { isSettingKey } from './settingsTransfer';

beforeEach(() => localStorage.clear());

describe('visits', () => {
  it('keeps the newest first, each address once, per account', () => {
    recordVisit('school.test~5', { path: '/courses/1/assignments/7', title: 'Lab report', context: 'Biology' }, new Date('2026-12-01T10:00:00Z'));
    recordVisit('school.test~5', { path: '/groups/3', title: 'Lab team' }, new Date('2026-12-02T10:00:00Z'));
    recordVisit('school.test~5', { path: '/courses/1/assignments/7', title: 'Lab report', context: 'Biology' }, new Date('2026-12-03T10:00:00Z'));
    const now = new Date('2026-12-04T10:00:00Z');
    expect(loadVisits('school.test~5', localStorage, now).map((v) => [v.path, v.at])).toEqual([
      ['/courses/1/assignments/7', '2026-12-03T10:00:00.000Z'],
      ['/groups/3', '2026-12-02T10:00:00.000Z'],
    ]);
    expect(loadVisits('school.test~6')).toEqual([]); // another account has its own
  });

  it('keeps three weeks, as Canvas keeps its own history', () => {
    const now = new Date('2026-12-30T10:00:00Z');
    recordVisit('o', { path: '/calendar', title: 'Calendar' }, new Date(now.getTime() - VISITS_KEEP_MS - 1000));
    recordVisit('o', { path: '/', title: 'Dashboard' }, new Date(now.getTime() - 1000));
    expect(loadVisits('o', localStorage, now).map((v) => v.path)).toEqual(['/']);
  });

  it(`keeps no more than ${VISITS_MAX}`, () => {
    for (let i = 0; i < VISITS_MAX + 5; i++) recordVisit('o', { path: `/groups/${i}`, title: `G${i}` });
    const list = loadVisits('o');
    expect(list).toHaveLength(VISITS_MAX);
    expect(list[0].path).toBe(`/groups/${VISITS_MAX + 4}`);
  });

  it('ignores a damaged record, clears on request, and is not exported as a setting', () => {
    const now = new Date('2026-12-02T10:00:00Z'); // a day after the visits below, whatever today is
    localStorage.setItem('courseline.visits.o', '{"not":"a list"}');
    expect(loadVisits('o', localStorage, now)).toEqual([]);
    localStorage.setItem('courseline.visits.o', JSON.stringify([{ path: 'https://evil.test', title: 'x', at: '2026-12-01' }, { path: '/groups/1', title: 'ok', at: '2026-12-01' }]));
    expect(loadVisits('o', localStorage, now).map((v) => v.path)).toEqual(['/groups/1']); // only Courseline addresses
    clearVisits('o');
    expect(loadVisits('o', localStorage, now)).toEqual([]);
    expect(isSettingKey('courseline.visits.o')).toBe(false);
  });
});
