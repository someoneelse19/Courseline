import { describe, expect, it } from 'vitest';
import type { AssignmentGroup, GradingPeriod } from '../api/types';
import { classGradeEstimate, classPercentile, computeGrade, groupShares, gradeTrend, medianComparison, neededAverage, defaultPeriod, periodForDueDate, periodsAreWeighted, periodWeighting, toModel, type GradeGroup, type GradeItem } from './grades';

let nextId = 1;
const group = (id: number, weight: number, o: Partial<GradeGroup> = {}): GradeGroup => ({ id, name: `G${id}`, weight, position: id, dropLowest: 0, dropHighest: 0, neverDrop: [], ...o });
const item = (groupId: number, points: number, score: number | null, o: Partial<GradeItem> = {}): GradeItem => ({
  id: nextId++, groupId, name: `I${nextId}`, dueAt: null, points, score, excused: false, omitted: false, gradedAt: null, ...o,
});

describe('computeGrade: weights', () => {
  const groups = [group(1, 40), group(2, 60)];
  // A (40%): 8/10 + 9/10 = 85%.  B (60%): 30/50 = 60%.  =>  0.4*85 + 0.6*60 = 70
  const graded = () => [item(1, 10, 8), item(1, 10, 9), item(2, 50, 30)];

  it('weights group percentages', () => {
    const r = computeGrade(groups, graded(), { weighted: true });
    expect(r.current).toBeCloseTo(70);
    expect(r.final).toBeCloseTo(70);
  });

  it('ignores ungraded work in "current" but counts it as 0 in "final"', () => {
    const r = computeGrade(groups, [...graded(), item(2, 10, null)], { weighted: true });
    expect(r.current).toBeCloseTo(70);
    expect(r.final).toBeCloseTo(64); // B becomes 30/60 = 50%  ->  0.4*85 + 0.6*50
  });

  it('rescales over only the groups that have graded work', () => {
    const r = computeGrade([group(1, 30), group(2, 70)], [item(1, 10, 9), item(2, 10, null)], { weighted: true });
    expect(r.current).toBeCloseTo(90);
    expect(r.final).toBeCloseTo(27); // 0.3*90 + 0.7*0
  });

  it('does not scale weights over 100% down (bug 6): two full groups weighted 60 + 50 give 110%', () => {
    const r = computeGrade([group(1, 60), group(2, 50)], [item(1, 10, 10), item(2, 10, 10)], { weighted: true });
    expect(r.current).toBeCloseTo(110);
    // Under 100% in all they are scaled up, as before.
    expect(computeGrade([group(1, 30), group(2, 20)], [item(1, 10, 10), item(2, 10, 5)], { weighted: true }).current).toBeCloseTo(80);
  });

  it('leaves a quiz waiting for manual grading out of the current grade, and counts its score so far in the final (bug 8)', () => {
    const r = computeGrade([group(1, 0)], [item(1, 10, 10), item(1, 10, 3, { pending: true })], { weighted: false });
    expect(r.current).toBeCloseTo(100);
    expect(r.final).toBeCloseTo(65);
    // A what-if score on it counts.
    const pending = item(1, 10, 3, { pending: true });
    expect(computeGrade([group(1, 0)], [item(1, 10, 10), pending], { weighted: false, overrides: { [pending.id]: 10 } }).current).toBeCloseTo(100);
  });

  it('falls back to the plain points total when every weight is 0', () => {
    expect(computeGrade([group(1, 0), group(2, 0)], [item(1, 10, 5), item(2, 10, 10)], { weighted: true }).current).toBeCloseTo(75);
  });
});

describe('computeGrade: plain points', () => {
  it('is total earned over total possible', () => {
    const r = computeGrade([group(1, 0), group(2, 0)], [item(1, 10, 8), item(1, 10, 9), item(2, 50, 30)], { weighted: false });
    expect(r.current).toBeCloseTo((47 / 70) * 100);
  });
});

describe('computeGrade: drop rules', () => {
  it('drops the lowest percentage and reports it', () => {
    const items = [item(1, 10, 8), item(1, 10, 9), item(1, 10, 3)];
    const r = computeGrade([group(1, 100, { dropLowest: 1 })], items, { weighted: true });
    expect(r.current).toBeCloseTo(85);
    expect(r.groups[1].current.dropped).toEqual([items[2].id]);
  });

  it('judges by percent, not points (2/5 is lower than 9/10)', () => {
    const a = item(1, 10, 9);
    const b = item(1, 5, 2);
    const r = computeGrade([group(1, 100, { dropLowest: 1 })], [a, b], { weighted: true });
    expect(r.current).toBeCloseTo(90);
    expect(r.groups[1].current.dropped).toEqual([b.id]);
  });

  it('never drops items on the never-drop list, and keeps at least one droppable item (as Canvas does)', () => {
    const low = item(1, 10, 2);
    const mid = item(1, 10, 5);
    const high = item(1, 10, 9);
    const r = computeGrade([group(1, 100, { dropLowest: 1, neverDrop: [low.id] })], [low, mid, high], { weighted: true });
    expect(r.groups[1].current.dropped).toEqual([mid.id]);
    // Only one droppable item: it always counts, so nothing is dropped.
    const alone = computeGrade([group(1, 100, { dropLowest: 1, neverDrop: [low.id] })], [low, high], { weighted: true });
    expect(alone.groups[1].current.dropped).toEqual([]);
  });

  it('drops the assignment that gives the best total, not the lowest percentage (bug 7)', () => {
    // Dropping the 0/1 (the lowest percentage) leaves (50 + 85) / 200 = 67.5%; dropping the 50/100 leaves 85/101.
    const tiny = item(1, 1, 0);
    const half = item(1, 100, 50);
    const most = item(1, 100, 85);
    const r = computeGrade([group(1, 100, { dropLowest: 1 })], [tiny, half, most], { weighted: true });
    expect(r.groups[1].current.dropped).toEqual([half.id]);
    expect(r.current).toBeCloseTo((85 / 101) * 100);
  });

  it('supports dropping the highest', () => {
    const r = computeGrade([group(1, 100, { dropHighest: 1 })], [item(1, 10, 10), item(1, 10, 6), item(1, 10, 8)], { weighted: true });
    expect(r.current).toBeCloseTo(70);
  });

  it('always keeps at least one item', () => {
    const r = computeGrade([group(1, 100, { dropLowest: 5 })], [item(1, 10, 4), item(1, 10, 6)], { weighted: true });
    expect(r.groups[1].current.counted).toBe(1);
    expect(r.current).toBeCloseTo(60);
  });

  it('drops ungraded zeros first in the final grade', () => {
    const r = computeGrade([group(1, 100, { dropLowest: 1 })], [item(1, 10, 8), item(1, 10, 9), item(1, 10, null)], { weighted: true });
    expect(r.final).toBeCloseTo(85);
  });
});

describe('computeGrade: special items', () => {
  it('ignores excused and "omit from final grade" items', () => {
    const r = computeGrade([group(1, 100)], [item(1, 10, 10), item(1, 10, 0, { excused: true }), item(1, 100, 0, { omitted: true })], { weighted: true });
    expect(r.current).toBeCloseTo(100);
    expect(r.final).toBeCloseTo(100);
  });

  it('extra credit (a 0-point item with a score) only adds to earned', () => {
    expect(computeGrade([group(1, 100)], [item(1, 10, 10), item(1, 0, 2)], { weighted: true }).current).toBeCloseTo(120);
  });

  it('is null (not 0) when nothing is graded yet', () => {
    const r = computeGrade([group(1, 100)], [item(1, 10, null)], { weighted: true });
    expect(r.current).toBeNull();
    expect(r.final).toBeCloseTo(0);
  });
});

describe('what-if overrides', () => {
  it('replaces ungraded and graded scores without touching the real data', () => {
    const a = item(1, 10, 8);
    const b = item(1, 10, null);
    const gs = [group(1, 100)];
    expect(computeGrade(gs, [a, b], { weighted: true, overrides: { [b.id]: 10 } }).current).toBeCloseTo(90);
    expect(computeGrade(gs, [a, b], { weighted: true, overrides: { [a.id]: 2 } }).current).toBeCloseTo(20);
    expect(a.score).toBe(8);
  });
});

describe('gradeTrend', () => {
  it('replays the grade in the order work was graded', () => {
    const a = item(1, 10, 10, { gradedAt: '2026-01-01' });
    const b = item(1, 10, 5, { gradedAt: '2026-01-05' });
    const c = item(1, 10, 6, { gradedAt: '2026-01-03' });
    const t = gradeTrend([group(1, 100)], [a, b, c], true);
    expect(t.map((p) => p.item.id)).toEqual([a.id, c.id, b.id]);
    expect(t.map((p) => p.running)).toEqual([expect.closeTo(100), expect.closeTo(80), expect.closeTo(70)]);
  });
});

describe('neededAverage', () => {
  const gs = [group(1, 100)];
  const items = () => [item(1, 10, 8), item(1, 10, null)];

  it('solves for the average needed on the remaining work', () => {
    const r = neededAverage(gs, items(), { weighted: true }, 80);
    expect(r.status).toBe('reachable');
    expect(r.needed).toBeCloseTo(80, 1); // (8 + 8) / 20
  });

  it('says when a goal is already secured, out of reach, or nothing is left', () => {
    expect(neededAverage(gs, items(), { weighted: true }, 40).status).toBe('secured');
    const out = neededAverage(gs, items(), { weighted: true }, 95);
    expect(out.status).toBe('unreachable');
    expect(out.bestPossible).toBeCloseTo(90);
    expect(neededAverage(gs, [item(1, 10, 8)], { weighted: true }, 90).status).toBe('none');
  });

  it('treats what-if scores as assumptions, not remaining work', () => {
    const [a, b] = items();
    expect(neededAverage(gs, [a, b], { weighted: true, overrides: { [b.id]: 10 } }, 90).status).toBe('none');
  });
});

describe('toModel', () => {
  it('maps Canvas groups, rules and submissions, skipping not-graded assignments', () => {
    const canvas = [
      {
        id: 5, name: 'HW', position: 1, group_weight: 25, rules: { drop_lowest: 2, never_drop: [9] },
        assignments: [
          { id: 9, course_id: 1, name: 'A1', due_at: null, points_possible: 20, html_url: '', submission: { workflow_state: 'graded', score: 18, graded_at: '2026-02-01' } },
          { id: 10, course_id: 1, name: 'Survey', due_at: null, points_possible: 0, html_url: '', grading_type: 'not_graded' },
        ],
      },
    ] as AssignmentGroup[];
    const m = toModel(canvas);
    expect(m.groups[0]).toMatchObject({ weight: 25, dropLowest: 2, neverDrop: [9] });
    expect(m.items).toHaveLength(1);
    expect(m.items[0]).toMatchObject({ score: 18, points: 20, gradedAt: '2026-02-01' });
  });
});

describe('medianComparison', () => {
  it('re-scores graded work at the class median, on the same assignments', () => {
    const groups = [group(1, 0)];
    const a = item(1, 10, 9);
    const b = item(1, 10, 7);
    const c = item(1, 10, 10); // no statistics: left out of both numbers
    const r = medianComparison(groups, [a, b, c], false, new Map([[a.id, 8], [b.id, 8]]));
    expect(r.you).toBeCloseTo(80);
    expect(r.median).toBeCloseTo(80);
    expect(r.covered).toBe(2);
    expect(r.graded).toBe(3);
    const r2 = medianComparison(groups, [a, b], false, new Map([[a.id, 6], [b.id, 6]]));
    expect(r2.you).toBeCloseTo(80);
    expect(r2.median).toBeCloseTo(60);
  });
});

describe('toModel: never-drop ids sent as strings', () => {
  it('still never drops them', () => {
    const groups = [{ id: 1, name: 'G', position: 1, group_weight: 0, rules: { drop_lowest: 1, never_drop: ['700'] as unknown as number[] }, assignments: [
      { id: 700, name: 'Low', points_possible: 10, submission: { score: 1 } },
      { id: 701, name: 'High', points_possible: 10, submission: { score: 9 } },
    ] }] as unknown as AssignmentGroup[];
    const model = toModel(groups);
    expect(model.groups[0].neverDrop).toEqual([700]);
    // Drop lowest 1, but 700 (the lowest) is protected and 701 is the only droppable one, which always counts:
    // (1 + 9) / 20. Before, the string id did not match and 700 was dropped (9/10).
    expect(computeGrade(model.groups, model.items, { weighted: false }).current).toBeCloseTo(50);
  });
});

describe('classPercentile', () => {
  const stats = (min: number, lower_q: number | undefined, median: number, upper_q: number | undefined, max: number) => ({ min, lower_q, median, upper_q, max });

  it('places your grade between the class grades at each quartile', () => {
    const groups = [group(1, 0)];
    const a = item(1, 10, 8);
    const b = item(1, 10, 8);
    // Class grades: min 20%, lower quartile 40%, median 60%, upper quartile 80%, max 100%. You: 80% -> 75th.
    const s = new Map([[a.id, stats(2, 4, 6, 8, 10)], [b.id, stats(2, 4, 6, 8, 10)]]);
    expect(classPercentile(groups, [a, b], false, s).percentile).toBeCloseTo(75);
    const c = item(1, 10, 7);
    expect(classPercentile(groups, [c], false, new Map([[c.id, stats(2, 4, 6, 8, 10)]])).percentile).toBeCloseTo(62.5);
  });

  it('uses only lowest, median and highest when an assignment has no quartiles', () => {
    const a = item(1, 10, 8);
    const r = classPercentile([group(1, 0)], [a], false, new Map([[a.id, stats(0, undefined, 6, undefined, 10)]]));
    expect(r.percentile).toBeCloseTo(75); // halfway from the median (6) to the highest (10)
  });

  it('is 0 or 100 at the ends, and the middle of a stretch where many have the same grade', () => {
    const groups = [group(1, 0)];
    const top = item(1, 10, 10);
    const bottom = item(1, 10, 1);
    const mid = item(1, 10, 6);
    expect(classPercentile(groups, [top], false, new Map([[top.id, stats(2, 4, 6, 8, 10)]])).percentile).toBe(100);
    expect(classPercentile(groups, [bottom], false, new Map([[bottom.id, stats(2, 4, 6, 8, 10)]])).percentile).toBe(0);
    expect(classPercentile(groups, [mid], false, new Map([[mid.id, stats(2, 6, 6, 6, 10)]])).percentile).toBeCloseTo(50);
  });

  it('counts only the graded assignments that have statistics, and says how many', () => {
    const a = item(1, 10, 8);
    const b = item(1, 10, 3); // no statistics: left out
    const r = classPercentile([group(1, 0)], [a, b], false, new Map([[a.id, stats(2, 4, 6, 8, 10)]]));
    expect(r).toMatchObject({ covered: 1, graded: 2 });
    expect(r.percentile).toBeCloseTo(75);
    expect(classPercentile([group(1, 0)], [b], false, new Map()).percentile).toBeNull();
  });
});

describe('groupShares', () => {
  it('uses the weights in a weighted course, empty groups included', () => {
    const shares = groupShares([group(1, 40), group(2, 60), group(3, 0)], [item(1, 10, 8)], true);
    expect([...shares]).toEqual([[1, 40], [2, 60], [3, 0]]);
  });

  it('uses the share of points possible in a points course, leaving out excused work', () => {
    const shares = groupShares([group(1, 0), group(2, 0), group(3, 0)], [item(1, 30, null), item(2, 10, 5), item(2, 50, null, { excused: true })], false);
    expect(shares.get(1)).toBeCloseTo(75);
    expect(shares.get(2)).toBeCloseTo(25);
    expect(shares.get(3)).toBe(0);
  });
});

describe('classGradeEstimate', () => {
  it('re-scores the graded work at each statistic', () => {
    const groups = [group(1, 0)];
    const a = item(1, 10, 8);
    const b = item(1, 10, 6);
    const stats = new Map([
      [a.id, { min: 2, mean: 6, median: 7, max: 10 }],
      [b.id, { min: 0, mean: 5, median: 5, max: 9 }],
    ]);
    const e = classGradeEstimate(groups, [a, b, item(1, 10, null)], false, stats);
    expect(e.you).toBeCloseTo(70);
    expect(e.low).toBeCloseTo(10);
    expect(e.mean).toBeCloseTo(55);
    expect(e.median).toBeCloseTo(60);
    expect(e.high).toBeCloseTo(95);
    expect(e.percentile).toBeGreaterThan(50);
    expect(e.covered).toBe(2);
  });

  it('keeps your real grade when some graded work has no statistics, and counts the class the same as you there', () => {
    const a = item(1, 10, 8);
    const extra = item(1, 0, 2); // extra credit, no statistics
    const e = classGradeEstimate([group(1, 0)], [a, extra], false, new Map([[a.id, { min: 2, mean: 6, median: 7, max: 10 }]]));
    expect(e.you).toBeCloseTo(100); // the ring's figure, not 80
    expect(e.median).toBeCloseTo(90);
    expect(e.high).toBeCloseTo(120);
    expect([e.covered, e.graded]).toEqual([1, 2]);
    // The work without statistics does not move your place in the class.
    const alone = classGradeEstimate([group(1, 0)], [a], false, new Map([[a.id, { min: 2, mean: 6, median: 7, max: 10 }]]));
    expect(e.percentile).toBeCloseTo(alone.percentile!);
  });

  it('has nothing to say without statistics', () => {
    expect(classGradeEstimate([group(1, 0)], [item(1, 10, 8)], false, new Map()).median).toBeNull();
  });
});

describe('grading periods', () => {
  const periods: GradingPeriod[] = [
    { id: 1, title: 'Q1', start_date: '2026-09-01T00:00:00Z', end_date: '2026-11-01T00:00:00Z', weight: 40 },
    { id: 2, title: 'Q2', start_date: '2026-11-01T00:00:00Z', end_date: '2027-01-15T00:00:00Z', weight: 60 },
  ];

  it('puts an assignment in the period its due date falls in (end included), undated in the last', () => {
    expect(periodForDueDate('2026-10-01T00:00:00Z', periods)).toBe(1);
    expect(periodForDueDate('2026-11-01T00:00:00Z', periods)).toBe(1); // the end belongs to Q1, not to Q2's start
    expect(periodForDueDate('2026-12-01T00:00:00Z', periods)).toBe(2);
    expect(periodForDueDate(null, periods)).toBe(2);
    expect(periodForDueDate('2027-03-01T00:00:00Z', periods)).toBeNull();
  });

  it('weights each period’s grade for the all-periods total', () => {
    const groups = [group(1, 0)];
    // Q1: 8/10 = 80%. Q2: 15/20 = 75%. Weighted: 0.4*80 + 0.6*75 = 77; plain: 23/30 = 76.67.
    const items = [item(1, 10, 8, { dueAt: '2026-10-01T00:00:00Z' }), item(1, 20, 15, { dueAt: '2026-12-01T00:00:00Z' })];
    const p = periodWeighting(items, periods)!;
    expect(computeGrade(groups, items, { weighted: false, periods: p }).current).toBeCloseTo(77);
    expect(computeGrade(groups, items, { weighted: false }).current).toBeCloseTo(76.667, 2);
    // A period with nothing graded is left out (current), counted as 0 when ungraded counts (final).
    const early = [items[0], item(1, 20, null, { dueAt: '2026-12-01T00:00:00Z' })];
    const pe = periodWeighting(early, periods)!;
    expect(computeGrade(groups, early, { weighted: false, periods: pe }).current).toBeCloseTo(80);
    expect(computeGrade(groups, early, { weighted: false, periods: pe }).final).toBeCloseTo(32);
    // What-if scores go through the same weighting.
    expect(computeGrade(groups, early, { weighted: false, periods: pe, overrides: { [early[1].id]: 20 } }).current).toBeCloseTo(92);
  });

  it('has no weighting when the periods carry no weights', () => {
    expect(periodWeighting([item(1, 10, 5)], periods.map((p) => ({ ...p, weight: null })))).toBeUndefined();
  });

  it('tells weighted from plain periods by which reading matches Canvas’s total', () => {
    const groups = [group(1, 0)];
    const items = [item(1, 10, 8, { dueAt: '2026-10-01T00:00:00Z' }), item(1, 20, 15, { dueAt: '2026-12-01T00:00:00Z' })];
    expect(periodsAreWeighted(groups, items, false, periods, 77)).toBe(true);
    expect(periodsAreWeighted(groups, items, false, periods, 76.67)).toBe(false);
    expect(periodsAreWeighted(groups, items, false, periods, null)).toBe(true);
  });

  it('opens on Canvas’s current period, else the one today is in, else the last one started', () => {
    expect(defaultPeriod(periods, 1)).toBe(1);
    expect(defaultPeriod(periods, null, Date.parse('2026-12-14T00:00:00Z'))).toBe(2);
    expect(defaultPeriod(periods, 99, Date.parse('2027-05-01T00:00:00Z'))).toBe(2);
    expect(defaultPeriod([], null)).toBeNull();
  });
});
