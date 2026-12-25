// Pure helpers for rubrics: which rating a score picked, the total, and what a half-filled form sends.
import type { RubricAssessmentRecord, RubricCriterion, RubricRating, RubricScore, RubricScores } from '../api/types';

/**
 * The rating a score picked: by id when Canvas gave one (REST), else by name and points (GraphQL gives the rating's
 * name), else the one with those points.
 */
export function ratingFor(c: Pick<RubricCriterion, 'ratings'>, score: RubricScore | undefined): RubricRating | undefined {
  if (!score) return undefined;
  if (score.rating_id) {
    const byId = c.ratings.find((r) => r.id === score.rating_id);
    if (byId) return byId;
  }
  if (score.points == null) return undefined;
  return c.ratings.find((r) => r.points === score.points && (!score.description || r.description === score.description)) ?? c.ratings.find((r) => r.points === score.points);
}

/** The points a filled-in rubric adds up to, leaving out criteria that do not count; null while nothing has points. */
export function rubricTotal(criteria: Pick<RubricCriterion, 'id' | 'ignore_for_scoring'>[], scores: RubricScores): number | null {
  let total: number | null = null;
  for (const c of criteria) {
    const p = scores[c.id]?.points;
    if (c.ignore_for_scoring || p == null || !Number.isFinite(p)) continue;
    total = (total ?? 0) + p;
  }
  return total;
}

/** The most points the rubric gives, leaving out criteria that do not count. */
export function rubricMax(criteria: Pick<RubricCriterion, 'points' | 'ignore_for_scoring'>[]): number {
  return criteria.reduce((sum, c) => sum + (c.ignore_for_scoring ? 0 : c.points), 0);
}

/**
 * The criteria a form must still fill in before it can be sent: every criterion that counts needs a rating or points
 * (Canvas takes a rubric half filled in, but a review is meant to cover it all).
 */
export function unscoredCriteria(criteria: Pick<RubricCriterion, 'id' | 'ignore_for_scoring'>[], scores: RubricScores): string[] {
  return criteria.filter((c) => !c.ignore_for_scoring && !scores[c.id]?.rating_id && !(scores[c.id]?.points != null && Number.isFinite(scores[c.id]!.points))).map((c) => c.id);
}

/** Choosing a rating: its points and id; choosing it again clears both (the comment stays). */
export function pickRating(scores: RubricScores, criterionId: string, rating: Pick<RubricRating, 'id' | 'points'>): RubricScores {
  const now = scores[criterionId] ?? {};
  const same = now.rating_id === rating.id;
  return { ...scores, [criterionId]: { ...now, rating_id: same ? null : rating.id, points: same ? null : rating.points } };
}

/** A score from a filled-in rubric, as the form starts from it (the rating's id worked out when only its name came). */
export function formScores(criteria: Pick<RubricCriterion, 'id' | 'ratings'>[], scores: RubricScores | undefined): RubricScores {
  const out: RubricScores = {};
  for (const c of criteria) {
    const s = scores?.[c.id];
    if (!s) continue;
    out[c.id] = { points: s.points ?? null, rating_id: s.rating_id ?? ratingFor(c, s)?.id ?? null, comments: s.comments ?? '' };
  }
  return out;
}

/** Whether two rubrics say the same: a criterion with no rating, points or comment is one left out. */
export function sameScores(criteria: Pick<RubricCriterion, 'id'>[], a: RubricScores, b: RubricScores): boolean {
  return criteria.every(({ id }) => (a[id]?.rating_id ?? null) === (b[id]?.rating_id ?? null) && (a[id]?.points ?? null) === (b[id]?.points ?? null) && (a[id]?.comments ?? '') === (b[id]?.comments ?? ''));
}

/** One filled-in rubric the assignment page can show: the teacher's, the student's own, or a classmate's review (numbered). */
export interface RubricViewOption {
  key: string;
  kind: 'grading' | 'self' | 'peer';
  n?: number;
  scores: RubricScores;
}

/**
 * The filled-in rubrics of the student's submission, teacher's first: REST's rubric_assessment is the teacher's (only
 * once posted); GraphQL adds the self-assessment and classmates' reviews.
 */
export function rubricViews(teacher: RubricScores | undefined, records: RubricAssessmentRecord[]): RubricViewOption[] {
  const out: RubricViewOption[] = [];
  const grading = teacher && Object.keys(teacher).length > 0 ? teacher : records.find((r) => r.type === 'grading')?.scores;
  if (grading) out.push({ key: 'grading', kind: 'grading', scores: grading });
  const self = records.find((r) => r.type === 'self_assessment');
  if (self) out.push({ key: 'self', kind: 'self', scores: self.scores });
  records
    .filter((r) => r.type === 'peer_review')
    .forEach((r, i) => out.push({ key: `peer-${r.id}`, kind: 'peer', n: i + 1, scores: r.scores }));
  return out;
}
