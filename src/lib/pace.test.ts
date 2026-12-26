import { describe, expect, it } from 'vitest';
import type { Assignment, Module } from '../api/types';
import { paceOf } from './pace';

const now = Date.now();
const day = (n: number) => new Date(now + n * 24 * 3600e3).toISOString();
const work = (id: number, due: number | null, over: Partial<Assignment> = {}): Assignment => ({ id, course_id: 1, name: `A${id}`, due_at: due === null ? null : day(due), points_possible: 1, html_url: '', submission: { workflow_state: 'unsubmitted' }, ...over });
const done = { submission: { workflow_state: 'submitted' } };
const missing = { submission: { workflow_state: 'unsubmitted', missing: true } };
const unit = (id: number, items: [string, number][]): Module => ({ id, name: `Unit ${id}`, position: id, items: items.map(([type, content_id], i) => ({ id: i, module_id: id, position: i, title: '', type, content_id })) });

describe('paceOf', () => {
  const list = [work(1, -10, done), work(2, -3, missing), work(3, 4, { quiz_id: 30 }), work(4, 8, { discussion_topic: { id: 40 } }), work(5, null)];
  const modules = [unit(2, [['Quiz', 30], ['Discussion', 40], ['Page', 1]]), unit(1, [['Assignment', 1], ['Assignment', 2]]), unit(3, [['File', 1]])];
  const pace = paceOf(modules, list, 'Other', now);

  it('puts work in its unit, quizzes and discussions by their own ids, and the rest together last', () => {
    expect(pace.units.map((u) => [u.name, u.work.map((a) => a.id)])).toEqual([['Unit 1', [1, 2]], ['Unit 2', [3, 4]], ['Other', [5]]]);
    expect(pace.units[0]).toMatchObject({ done: 1, missing: 1, from: day(-10), to: day(-3) });
    expect(pace.units[2]).toMatchObject({ from: null, to: null });
  });

  it('says how far behind, and what is next', () => {
    expect(pace).toMatchObject({ done: 1, total: 5, missing: 1, daysBehind: 3 });
    expect(pace.next?.id).toBe(3);
  });

  it('is on schedule with nothing missing; work in two units counts once', () => {
    const p = paceOf([unit(1, [['Assignment', 1]]), unit(2, [['Assignment', 1]])], [work(1, 2)], 'Other', now);
    expect(p).toMatchObject({ missing: 0, daysBehind: 0 });
    expect(p.units).toHaveLength(1);
  });

  it('does not count work past its date that Canvas has not marked missing, nor the days since', () => {
    const p = paceOf([unit(1, [['Assignment', 1], ['Assignment', 2]])], [work(1, -20), work(2, -3, missing)], 'Other', now);
    expect(p).toMatchObject({ missing: 1, daysBehind: 3 });
    expect(p.units[0].missing).toBe(1);
    expect(paceOf([], [work(1, -20)], 'Other', now)).toMatchObject({ missing: 0, daysBehind: 0 });
  });
});
