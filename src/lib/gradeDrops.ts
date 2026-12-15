// Drop rules inside an assignment group (drop lowest / highest N, never drop), worked out the way Canvas does
// (AssignmentGroupGradeCalculator in Canvas's gradebook). Dropping "the lowest percentages" is not what Canvas does: with
// assignments worth different points it keeps the set of assignments that gives the best group score (and, for drop
// highest, then the worst), found by a binary search on the score ratio (the "q" below).

export interface DropEntry {
  item: { id: number; points: number };
  score: number;
}

export interface DropRules {
  dropLowest: number;
  dropHighest: number;
  neverDrop: number[];
}

const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);

// Highest rated score first (or lowest), then the assignment id, as Canvas sorts, so ties drop the same assignment.
const descending = ([a, ea]: [number, DropEntry], [b, eb]: [number, DropEntry]) => b - a || ea.item.id - eb.item.id;
const ascending = ([a, ea]: [number, DropEntry], [b, eb]: [number, DropEntry]) => a - b || ea.item.id - eb.item.id;

/** Of `entries`, the `count` to keep: those with the best total (`best`) or the worst, the never-drop ones always counted. */
function keep<T extends DropEntry>(entries: T[], cannotDrop: T[], count: number, best: boolean, maxPoints: number): T[] {
  const keepCount = Math.max(1, count);
  if (entries.length <= keepCount) return entries;
  const all = [...entries, ...cannotDrop];
  const pointed = all.filter((e) => e.item.points > 0);
  const unpointed = all.filter((e) => e.item.points <= 0);
  if (!pointed.length) return best ? byScore(entries, keepCount, keepCount) : byScore(entries, entries.length, keepCount);
  const grades = pointed.map((e) => e.score / e.item.points).sort((a, b) => a - b);
  let low = grades[0];
  let high = grades[grades.length - 1];
  if (unpointed.length) {
    // Extra credit with no points possible can lift the ratio above any one assignment's.
    const possible = sum(pointed.map((e) => e.item.points));
    high = (Math.max(possible, sum(pointed.map((e) => e.score))) + sum(unpointed.map((e) => e.score))) / possible;
  }
  const fixed = (q: number) => sum(cannotDrop.map((e) => e.score - q * e.item.points));
  const f = (q: number): [number, T[]] => {
    const rated = entries.map((e): [number, T] => [e.score - q * e.item.points, e]).sort(best ? descending : ascending);
    const kept = rated.slice(0, keepCount);
    return [sum(kept.map(([x]) => x)) + fixed(q), kept.map(([, e]) => e)];
  };
  let mid = (low + high) / 2;
  let [x, kept] = f(mid);
  // Two different ratios of totals this size differ by more than this, so the search has found the set by then.
  const threshold = 1 / (2 * keepCount * maxPoints ** 2);
  while (high - low >= threshold) {
    if (x < 0) high = mid;
    else low = mid;
    mid = (low + high) / 2;
    if (mid === high || mid === low) break;
    [x, kept] = f(mid);
  }
  return kept;
}

/** No assignment has points possible (all extra credit): keep the highest scores, then of those the lowest. */
function byScore<T extends DropEntry>(entries: T[], keepHighest: number, keepLowest: number): T[] {
  const sorted = [...entries].sort((a, b) => a.score - b.score || a.item.id - b.item.id);
  return sorted.slice(sorted.length - keepHighest).slice(0, keepLowest);
}

/** The entries a group's drop rules keep, and those they drop. */
export function applyDrops<T extends DropEntry>(entries: T[], rules: DropRules): { kept: T[]; dropped: T[] } {
  if (rules.dropLowest <= 0 && rules.dropHighest <= 0) return { kept: entries, dropped: [] };
  const cannotDrop = entries.filter((e) => rules.neverDrop.includes(e.item.id));
  const droppable = entries.filter((e) => !rules.neverDrop.includes(e.item.id));
  if (!droppable.length) return { kept: entries, dropped: [] };
  // At least one droppable assignment always counts, and drop highest gives way to drop lowest.
  const dropLowest = Math.min(Math.max(0, rules.dropLowest), droppable.length - 1);
  const dropHighest = dropLowest + rules.dropHighest >= droppable.length ? 0 : Math.max(0, rules.dropHighest);
  const keepHighest = droppable.length - dropLowest;
  const keepLowest = keepHighest - dropHighest;
  const maxPoints = Math.max(...droppable.map((e) => e.item.points));
  const keptSet = new Set(
    droppable.some((e) => e.item.points > 0)
      ? keep(keep(droppable, cannotDrop, keepHighest, true, maxPoints), cannotDrop, keepLowest, false, maxPoints)
      : byScore(droppable, keepHighest, keepLowest),
  );
  return { kept: entries.filter((e) => keptSet.has(e) || cannotDrop.includes(e)), dropped: droppable.filter((e) => !keptSet.has(e)) };
}
