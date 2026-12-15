// Grade maths, mirroring how Canvas computes a course total from assignment groups. Pure functions,
// no React: the page feeds in Canvas data (plus optional what-if scores) and gets numbers back.
//
//   current = graded work only (ungraded is ignored)      final = ungraded counts as 0
//   weighted course: Σ(weight × group %) / Σ(weights of groups that have counted work)
//   plain course:    Σ points earned / Σ points possible
// Drop rules (lowest / highest N, never-drop list) apply inside each group, per Canvas.

import type { AssignmentGroup, GradingPeriod } from '../api/types';

export interface GradeItem {
  id: number;
  groupId: number;
  name: string;
  dueAt: string | null;
  points: number;
  score: number | null; // null = not graded
  excused: boolean;
  omitted: boolean; // "omit from final grade"
  gradedAt: string | null;
}

export interface GradeGroup {
  id: number;
  name: string;
  weight: number; // percent
  position: number;
  dropLowest: number;
  dropHighest: number;
  neverDrop: number[];
}

export interface GroupStat {
  earned: number;
  possible: number;
  pct: number | null; // null when nothing counts yet
  counted: number;
  dropped: number[]; // item ids
}

export interface GradeResult {
  current: number | null; // percent
  final: number | null;
  groups: Record<number, { current: GroupStat; final: GroupStat }>;
}

export interface GradeOptions {
  weighted: boolean;
  /** What-if scores by item id, used in place of the real score. */
  overrides?: Record<number, number | null>;
  /** If set, only these items count as graded (used to replay the grade after each assignment). */
  onlyGraded?: Set<number>;
  /** Weighted grading periods (the "All grading periods" total): each period's grade weighted as Canvas does. */
  periods?: PeriodWeighting;
}

interface Entry {
  item: GradeItem;
  score: number;
}

export function toModel(groups: AssignmentGroup[]): { groups: GradeGroup[]; items: GradeItem[] } {
  const outGroups: GradeGroup[] = [];
  const items: GradeItem[] = [];
  for (const g of [...groups].sort((a, b) => a.position - b.position)) {
    outGroups.push({
      id: g.id,
      name: g.name,
      weight: g.group_weight ?? 0,
      position: g.position,
      dropLowest: g.rules?.drop_lowest ?? 0,
      dropHighest: g.rules?.drop_highest ?? 0,
      // Canvas's own pages send these ids as strings; the items' ids are numbers.
      neverDrop: (g.rules?.never_drop ?? []).map(Number).filter(Number.isFinite),
    });
    for (const a of g.assignments ?? []) {
      if (a.grading_type === 'not_graded') continue;
      const sub = a.submission;
      items.push({
        id: a.id,
        groupId: g.id,
        name: a.name,
        dueAt: a.due_at,
        points: a.points_possible ?? 0,
        score: sub?.score ?? null,
        excused: !!sub?.excused,
        omitted: !!a.omit_from_final_grade,
        gradedAt: sub?.graded_at ?? null,
      });
    }
  }
  return { groups: outGroups, items };
}

const pctOf = (e: Entry) => (e.item.points > 0 ? e.score / e.item.points : Infinity); // extra credit is never "lowest"

function applyDrops(entries: Entry[], g: GradeGroup): { kept: Entry[]; dropped: Entry[] } {
  if (entries.length <= 1 || (g.dropLowest <= 0 && g.dropHighest <= 0)) return { kept: entries, dropped: [] };
  const droppable = entries.filter((e) => !g.neverDrop.includes(e.item.id)).sort((a, b) => pctOf(a) - pctOf(b) || b.item.points - a.item.points);
  const low = droppable.slice(0, Math.min(g.dropLowest, entries.length - 1));
  const rest = droppable.filter((e) => !low.includes(e));
  const highCount = Math.max(0, Math.min(g.dropHighest, entries.length - low.length - 1, rest.length));
  const high = highCount ? rest.slice(rest.length - highCount) : [];
  const dropped = [...low, ...high];
  return { kept: entries.filter((e) => !dropped.includes(e)), dropped };
}

function stat(entries: Entry[], g: GradeGroup): GroupStat {
  const { kept, dropped } = applyDrops(entries, g);
  const earned = kept.reduce((n, e) => n + e.score, 0);
  const possible = kept.reduce((n, e) => n + e.item.points, 0);
  return { earned, possible, pct: possible > 0 ? (earned / possible) * 100 : null, counted: kept.length, dropped: dropped.map((e) => e.item.id) };
}

export function computeGrade(groups: GradeGroup[], items: GradeItem[], opts: GradeOptions): GradeResult {
  const out: GradeResult['groups'] = {};
  for (const g of groups) {
    const mine = items.filter((i) => i.groupId === g.id && !i.excused && !i.omitted);
    const graded: Entry[] = [];
    const everything: Entry[] = [];
    for (const item of mine) {
      const real = opts.onlyGraded && !opts.onlyGraded.has(item.id) ? null : item.score;
      const score = opts.overrides && item.id in opts.overrides ? opts.overrides[item.id] : real;
      if (score != null) graded.push({ item, score });
      if (item.points > 0 || score != null) everything.push({ item, score: score ?? 0 });
    }
    out[g.id] = { current: stat(graded, g), final: stat(everything, g) };
  }

  const weightedOk = opts.weighted && groups.some((g) => g.weight > 0);
  const total = (which: 'current' | 'final'): number | null => {
    if (opts.periods) return periodTotal(groups, items, opts, opts.periods, which);
    if (weightedOk) {
      let w = 0;
      let sum = 0;
      for (const g of groups) {
        const s = out[g.id][which];
        if (s.pct == null || g.weight <= 0) continue;
        w += g.weight;
        sum += g.weight * s.pct;
      }
      return w > 0 ? sum / w : null;
    }
    let earned = 0;
    let possible = 0;
    for (const g of groups) {
      earned += out[g.id][which].earned;
      possible += out[g.id][which].possible;
    }
    return possible > 0 ? (earned / possible) * 100 : null;
  };
  return { current: total('current'), final: total('final'), groups: out };
}

export interface TrendPoint {
  item: GradeItem;
  running: number; // current grade right after this assignment was graded
}

/** The current grade replayed assignment by assignment, in the order they were graded. */
export function gradeTrend(groups: GradeGroup[], items: GradeItem[], weighted: boolean, periods?: PeriodWeighting): TrendPoint[] {
  const when = (i: GradeItem) => i.gradedAt ?? i.dueAt ?? '';
  const graded = items.filter((i) => i.score != null && !i.excused && !i.omitted).sort((a, b) => when(a).localeCompare(when(b)) || a.id - b.id);
  const seen = new Set<number>();
  const points: TrendPoint[] = [];
  for (const item of graded) {
    seen.add(item.id);
    const { current } = computeGrade(groups, items, { weighted, onlyGraded: new Set(seen), periods });
    if (current != null) points.push({ item, running: current });
  }
  return points;
}

export interface Needed {
  status: 'none' | 'secured' | 'reachable' | 'unreachable';
  remaining: number; // ungraded assignments still to come
  needed: number | null; // average percent required across them
  bestPossible: number | null; // final grade if every remaining one is perfect
}

/** What average score on the remaining (ungraded) work lands the final grade on `target`? */
export function neededAverage(groups: GradeGroup[], items: GradeItem[], opts: GradeOptions, target: number): Needed {
  const overrides = opts.overrides ?? {};
  const remaining = items.filter((i) => i.score == null && !i.excused && !i.omitted && i.points > 0 && !(i.id in overrides));
  const finalAt = (p: number) => {
    const assume = Object.fromEntries(remaining.map((i) => [i.id, (i.points * p) / 100]));
    return computeGrade(groups, items, { ...opts, overrides: { ...overrides, ...assume } }).final;
  };
  if (remaining.length === 0) return { status: 'none', remaining: 0, needed: null, bestPossible: null };
  const floor = finalAt(0);
  const best = finalAt(100);
  if (floor != null && floor >= target) return { status: 'secured', remaining: remaining.length, needed: 0, bestPossible: best };
  if (best == null || best < target) return { status: 'unreachable', remaining: remaining.length, needed: null, bestPossible: best };
  let lo = 0;
  let hi = 100;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if ((finalAt(mid) ?? 0) >= target) hi = mid;
    else lo = mid;
  }
  return { status: 'reachable', remaining: remaining.length, needed: hi, bestPossible: best };
}

export interface MedianComparison {
  you: number | null; // your grade over the covered work
  median: number | null; // the same work, scored at each assignment's class median
  covered: number; // graded assignments that have class statistics
  graded: number; // all graded assignments
}

/**
 * Estimates where the median student stands: your graded work re-scored at each assignment's class
 * median. Canvas publishes no course-level median, so this is an approximation (the median of each
 * assignment, not of each student's total). Both numbers use only the assignments that have
 * statistics, so the comparison is like for like.
 */
export function medianComparison(groups: GradeGroup[], items: GradeItem[], weighted: boolean, medians: Map<number, number>): MedianComparison {
  const gradedItems = items.filter((i) => i.score != null && !i.excused && !i.omitted);
  const covered = gradedItems.filter((i) => medians.has(i.id));
  const only = new Set(covered.map((i) => i.id));
  const overrides: Record<number, number | null> = {};
  for (const i of items) overrides[i.id] = only.has(i.id) ? medians.get(i.id)! : null;
  return {
    you: computeGrade(groups, items, { weighted, onlyGraded: only }).current,
    median: computeGrade(groups, items, { weighted, overrides }).current,
    covered: covered.length,
    graded: gradedItems.length,
  };
}

/** The class statistics of one assignment that the percentile reads (Canvas's score_statistics). */
export interface QuantileStats {
  min: number;
  lower_q?: number;
  median: number;
  upper_q?: number;
  max: number;
}

export interface ClassPercentile {
  percentile: number | null; // 0-100: the share of the class estimated to have a lower grade
  covered: number; // graded assignments that have class statistics
  graded: number; // all graded assignments
}

/**
 * Estimates your percentile in the class. Canvas publishes each assignment's lowest, quartiles, median and highest
 * score, not each student's total, so the class's grade at each of those points is approximated the way
 * medianComparison does it: your graded work re-scored at that point of every assignment (as if students kept the
 * same rank on every assignment, which spreads the class out more than it really is). Your grade over the same work is
 * then placed between those grades. The quartiles are used only when every assignment has them.
 */
export function classPercentile(groups: GradeGroup[], items: GradeItem[], weighted: boolean, stats: Map<number, QuantileStats>): ClassPercentile {
  const gradedItems = items.filter((i) => i.score != null && !i.excused && !i.omitted);
  const covered = gradedItems.filter((i) => stats.has(i.id));
  const out = { covered: covered.length, graded: gradedItems.length };
  if (!covered.length) return { percentile: null, ...out };
  const only = new Set(covered.map((i) => i.id));
  const you = computeGrade(groups, items, { weighted, onlyGraded: only }).current;
  if (you == null) return { percentile: null, ...out };

  const quartiles = covered.every((i) => stats.get(i.id)!.lower_q != null && stats.get(i.id)!.upper_q != null);
  const levels: Array<[number, keyof QuantileStats]> = quartiles
    ? [[0, 'min'], [25, 'lower_q'], [50, 'median'], [75, 'upper_q'], [100, 'max']]
    : [[0, 'min'], [50, 'median'], [100, 'max']];
  // The class's grade at each level; kept in order (drop rules can make the maths step back a little).
  const curve: Array<[number, number]> = [];
  for (const [p, key] of levels) {
    const overrides: Record<number, number | null> = {};
    for (const i of items) overrides[i.id] = only.has(i.id) ? (stats.get(i.id)![key] as number) : null;
    const grade = computeGrade(groups, items, { weighted, overrides }).current;
    if (grade == null) return { percentile: null, ...out };
    curve.push([p, Math.max(grade, curve.at(-1)?.[1] ?? -Infinity)]);
  }

  if (you < curve[0][1]) return { percentile: 0, ...out };
  if (you > curve.at(-1)![1]) return { percentile: 100, ...out };
  // Where your grade falls on the curve. On a flat stretch (many students with the same grade) the middle of it.
  const crossings: number[] = [];
  for (let k = 0; k + 1 < curve.length; k++) {
    const [p0, g0] = curve[k];
    const [p1, g1] = curve[k + 1];
    if (you < g0 || you > g1) continue;
    crossings.push(g1 === g0 ? p0 : p0 + ((you - g0) / (g1 - g0)) * (p1 - p0));
    if (g1 === g0) crossings.push(p1);
  }
  const percentile = crossings.length ? (Math.min(...crossings) + Math.max(...crossings)) / 2 : null;
  return { percentile, ...out };
}

/**
 * How much of the course total each assignment group carries, in percent, for every group (empty ones included). A
 * weighted course uses the instructor's weights (a weight of 0 carries nothing); a points course uses each group's share
 * of all the points possible (excused and omitted work left out). Weights that do not add up to 100 are shown as set:
 * Canvas scales the total by the weights of the groups that have work.
 */
export function groupShares(groups: GradeGroup[], items: GradeItem[], weighted: boolean): Map<number, number> {
  const out = new Map<number, number>();
  if (weighted && groups.some((g) => g.weight > 0)) {
    for (const g of groups) out.set(g.id, Math.max(0, g.weight));
    return out;
  }
  const counted = items.filter((i) => !i.excused && !i.omitted);
  const total = counted.reduce((n, i) => n + i.points, 0);
  for (const g of groups) {
    const mine = counted.filter((i) => i.groupId === g.id).reduce((n, i) => n + i.points, 0);
    out.set(g.id, total > 0 ? (mine / total) * 100 : 0);
  }
  return out;
}

/** An assignment's class statistics with the mean (Canvas's score_statistics). */
export interface FullStats extends QuantileStats {
  mean: number;
}

export interface ClassGradeEstimate {
  /** Your current grade over the work that has statistics (like for like with the class figures). */
  you: number | null;
  low: number | null;
  mean: number | null;
  median: number | null;
  high: number | null;
  percentile: number | null;
  covered: number;
  graded: number;
}

/**
 * The class's course grade estimated at its low, mean, median and high, plus your percentile: your graded work
 * re-scored at that statistic of every assignment (see medianComparison for why this is only an approximation).
 */
export function classGradeEstimate(groups: GradeGroup[], items: GradeItem[], weighted: boolean, stats: Map<number, FullStats>): ClassGradeEstimate {
  const { percentile, covered, graded } = classPercentile(groups, items, weighted, stats);
  const none = { you: null, low: null, mean: null, median: null, high: null, percentile, covered, graded };
  if (!covered) return none;
  const only = new Set(items.filter((i) => i.score != null && !i.excused && !i.omitted && stats.has(i.id)).map((i) => i.id));
  const at = (key: 'min' | 'mean' | 'median' | 'max') => {
    const overrides: Record<number, number | null> = {};
    for (const i of items) overrides[i.id] = only.has(i.id) ? stats.get(i.id)![key] : null;
    return computeGrade(groups, items, { weighted, overrides }).current;
  };
  return {
    you: computeGrade(groups, items, { weighted, onlyGraded: only }).current,
    low: at('min'),
    mean: at('mean'),
    median: at('median'),
    high: at('max'),
    percentile,
    covered,
    graded,
  };
}

// --- Grading periods ---


/** Weighted grading periods: which period each item falls in, and each period's weight (percent). */
export interface PeriodWeighting {
  periodOf: Map<number, number>;
  weights: Map<number, number>;
}

/**
 * The all-periods total when the periods are weighted, as Canvas works it out: each period's grade (its own items, the
 * same group weights and drop rules) times the period's weight, over the weights of the periods that have counted work,
 * divided by at most 100 (weights above 100 in all are not scaled down: Canvas's CourseGradeCalculator).
 */
function periodTotal(groups: GradeGroup[], items: GradeItem[], opts: GradeOptions, p: PeriodWeighting, which: 'current' | 'final'): number | null {
  let sum = 0;
  let weight = 0;
  let any = false;
  for (const [id, w] of p.weights) {
    const mine = items.filter((i) => p.periodOf.get(i.id) === id);
    const grade = computeGrade(groups, mine, { ...opts, periods: undefined })[which];
    if (grade == null) continue;
    any = true;
    sum += grade * Math.max(0, w);
    weight += Math.max(0, w);
  }
  if (!any) return null;
  return weight > 0 ? sum / Math.min(weight, 100) : 0;
}

/**
 * The grading period an assignment counts in, by its due date (Canvas: after the start, up to and including the end);
 * no due date: the last period. Null when the date falls outside every period.
 */
export function periodForDueDate(dueAt: string | null, periods: GradingPeriod[]): number | null {
  if (!periods.length) return null;
  if (!dueAt) return periods[periods.length - 1].id;
  const due = new Date(dueAt).getTime();
  const found = periods.find((p) => {
    const start = p.start_date ? new Date(p.start_date).getTime() : -Infinity;
    const end = p.end_date ? new Date(p.end_date).getTime() : Infinity;
    return start < due && due <= end;
  });
  return found?.id ?? null;
}

/** PeriodWeighting for these items, or undefined when the periods carry no weights (then the total is plain). */
export function periodWeighting(items: GradeItem[], periods: GradingPeriod[]): PeriodWeighting | undefined {
  if (!periods.some((p) => (p.weight ?? 0) > 0)) return undefined;
  const periodOf = new Map<number, number>();
  for (const i of items) {
    const id = periodForDueDate(i.dueAt, periods);
    if (id != null) periodOf.set(i.id, id);
  }
  return { periodOf, weights: new Map(periods.map((p) => [p.id, p.weight ?? 0])) };
}

/**
 * Whether the periods' weights are in use. Canvas's API does not say (a set keeps its weights when weighting is turned
 * off), so: when Canvas gave its own all-periods total, the reading (weighted or not) closer to it; otherwise weighted
 * whenever there are weights.
 */
export function periodsAreWeighted(groups: GradeGroup[], items: GradeItem[], weighted: boolean, periods: GradingPeriod[], canvasTotal: number | null | undefined): boolean {
  const p = periodWeighting(items, periods);
  if (!p) return false;
  if (canvasTotal == null) return true;
  const withWeights = computeGrade(groups, items, { weighted, periods: p }).current;
  const plain = computeGrade(groups, items, { weighted }).current;
  if (withWeights == null || plain == null) return true;
  return Math.abs(withWeights - canvasTotal) <= Math.abs(plain - canvasTotal);
}

/** The period the Grades screen opens on: Canvas's current one, else the one today falls in, else the last that started. */
export function defaultPeriod(periods: GradingPeriod[], currentId: number | null | undefined, now = Date.now()): number | null {
  if (currentId != null && periods.some((p) => p.id === currentId)) return currentId;
  const iso = new Date(now).toISOString();
  const today = periodForDueDate(iso, periods);
  if (today != null) return today;
  const started = periods.filter((p) => !p.start_date || new Date(p.start_date).getTime() <= now);
  return (started.at(-1) ?? periods[0])?.id ?? null;
}
