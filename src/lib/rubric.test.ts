import { describe, expect, it } from 'vitest';
import type { RubricAssessmentRecord, RubricCriterion } from '../api/types';
import { formScores, pickRating, ratingFor, rubricMax, rubricTotal, rubricViews, unscoredCriteria } from './rubric';

const criterion = (id: string, points: number, extra: Partial<RubricCriterion> = {}): RubricCriterion => ({
  id,
  description: `Criterion ${id}`,
  points,
  ratings: [
    { id: `${id}-full`, description: 'Full', points },
    { id: `${id}-half`, description: 'Half', points: points / 2 },
    { id: `${id}-none`, description: 'None', points: 0 },
  ],
  ...extra,
});

describe('ratingFor', () => {
  const c = criterion('a', 4);
  it('finds the rating by id first, then by name and points, then by points alone', () => {
    expect(ratingFor(c, { rating_id: 'a-half', points: 4 })?.id).toBe('a-half');
    expect(ratingFor(c, { points: 2, description: 'Half' })?.id).toBe('a-half');
    expect(ratingFor(c, { points: 0, description: 'Renamed' })?.id).toBe('a-none');
    expect(ratingFor(c, { points: 3 })).toBeUndefined();
    expect(ratingFor(c, undefined)).toBeUndefined();
  });
});

describe('totals', () => {
  const criteria = [criterion('a', 4), criterion('b', 6), criterion('c', 10, { ignore_for_scoring: true })];
  it('adds the points given, leaving out criteria that do not count; null while none has points', () => {
    expect(rubricTotal(criteria, {})).toBeNull();
    expect(rubricTotal(criteria, { a: { points: 2 }, c: { points: 10 } })).toBe(2);
    expect(rubricTotal(criteria, { a: { points: 2 }, b: { points: 6 } })).toBe(8);
    expect(rubricMax(criteria)).toBe(10);
  });

  it('lists the criteria still to fill in (a rating or points; not the ones that do not count)', () => {
    expect(unscoredCriteria(criteria, {})).toEqual(['a', 'b']);
    expect(unscoredCriteria(criteria, { a: { rating_id: 'a-none', points: 0 }, b: { comments: 'only a comment' } })).toEqual(['b']);
    expect(unscoredCriteria(criteria, { a: { points: 0 }, b: { points: 1.5 } })).toEqual([]);
  });
});

describe('pickRating', () => {
  it('sets the rating and its points, and clears both when picked again, keeping the comment', () => {
    const r = { id: 'a-half', points: 2 };
    const once = pickRating({ a: { comments: 'hm' } }, 'a', r);
    expect(once.a).toEqual({ comments: 'hm', rating_id: 'a-half', points: 2 });
    expect(pickRating(once, 'a', r).a).toEqual({ comments: 'hm', rating_id: null, points: null });
  });
});

describe('formScores', () => {
  it('starts a form from a filled-in rubric, working out the rating id GraphQL leaves out', () => {
    const criteria = [criterion('a', 4), criterion('b', 6)];
    expect(formScores(criteria, { a: { points: 2, description: 'Half', comments: 'ok' }, gone: { points: 1 } })).toEqual({ a: { points: 2, rating_id: 'a-half', comments: 'ok' } });
    expect(formScores(criteria, undefined)).toEqual({});
  });
});

describe('rubricViews', () => {
  it("puts the teacher's first (REST's, else GraphQL's), then the student's own, then classmates' numbered", () => {
    const records: RubricAssessmentRecord[] = [
      { id: 1, type: 'peer_review', assessorId: null, scores: { a: { points: 1 } } },
      { id: 2, type: 'self_assessment', assessorId: 9, scores: { a: { points: 3 } } },
      { id: 3, type: 'grading', assessorId: 4, scores: { a: { points: 4 } } },
      { id: 4, type: 'peer_review', assessorId: null, scores: {} },
    ];
    expect(rubricViews({ a: { points: 2 } }, records).map((v) => [v.key, v.kind, v.n, v.scores.a?.points])).toEqual([
      ['grading', 'grading', undefined, 2],
      ['self', 'self', undefined, 3],
      ['peer-1', 'peer', 1, 1],
      ['peer-4', 'peer', 2, undefined],
    ]);
    expect(rubricViews({}, records)[0].scores).toEqual({ a: { points: 4 } }); // nothing posted in REST: GraphQL's
    expect(rubricViews(undefined, [])).toEqual([]);
  });
});
