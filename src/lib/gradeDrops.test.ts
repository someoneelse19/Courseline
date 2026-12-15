import { describe, expect, it } from 'vitest';
import { applyDrops, type DropEntry } from './gradeDrops';

const entry = (id: number, points: number, score: number): DropEntry => ({ item: { id, points }, score });
const ratio = (es: DropEntry[]) => es.reduce((n, e) => n + e.score, 0) / es.reduce((n, e) => n + e.item.points, 0);

/** Every way to pick `k` of `xs`. */
function choose<T>(xs: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (xs.length < k) return [];
  const [first, ...rest] = xs;
  return [...choose(rest, k - 1).map((c) => [first, ...c]), ...choose(rest, k)];
}

/** Canvas's rule, by brute force: keep the best set of the size drop-lowest leaves, then of that the worst for drop-highest. */
function bruteForce(entries: DropEntry[], dropLowest: number, dropHighest: number, neverDrop: number[]): number {
  const fixed = entries.filter((e) => neverDrop.includes(e.item.id));
  const droppable = entries.filter((e) => !neverDrop.includes(e.item.id));
  const low = Math.min(dropLowest, droppable.length - 1);
  const high = low + dropHighest >= droppable.length ? 0 : dropHighest;
  const best = choose(droppable, droppable.length - low).reduce((a, b) => (ratio([...b, ...fixed]) > ratio([...a, ...fixed]) ? b : a));
  const worst = choose(best, best.length - high).reduce((a, b) => (ratio([...b, ...fixed]) < ratio([...a, ...fixed]) ? b : a));
  return ratio([...worst, ...fixed]);
}

describe('applyDrops (Canvas’s method)', () => {
  it('keeps everything without rules', () => {
    const es = [entry(1, 10, 1), entry(2, 10, 9)];
    expect(applyDrops(es, { dropLowest: 0, dropHighest: 0, neverDrop: [] })).toEqual({ kept: es, dropped: [] });
  });

  it('drops the assignment whose removal gives the best total', () => {
    const es = [entry(1, 1, 0), entry(2, 100, 50), entry(3, 100, 85)];
    expect(applyDrops(es, { dropLowest: 1, dropHighest: 0, neverDrop: [] }).dropped.map((e) => e.item.id)).toEqual([2]);
  });

  it('drops the highest by the same rule, after the lowest', () => {
    const es = [entry(1, 10, 10), entry(2, 10, 6), entry(3, 10, 8), entry(4, 10, 2)];
    const { dropped } = applyDrops(es, { dropLowest: 1, dropHighest: 1, neverDrop: [] });
    expect(dropped.map((e) => e.item.id).sort()).toEqual([1, 4]);
  });

  it('keeps extra credit (no points possible) when dropping the lowest', () => {
    const es = [entry(1, 0, 2), entry(2, 10, 5), entry(3, 10, 7)];
    expect(applyDrops(es, { dropLowest: 1, dropHighest: 0, neverDrop: [] }).dropped.map((e) => e.item.id)).toEqual([2]);
  });

  it('with only extra credit, drops by score', () => {
    const es = [entry(1, 0, 2), entry(2, 0, 5), entry(3, 0, 1)];
    expect(applyDrops(es, { dropLowest: 1, dropHighest: 1, neverDrop: [] }).kept.map((e) => e.item.id)).toEqual([1]);
  });

  it('matches a brute-force search on many random groups', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let run = 0; run < 300; run++) {
      const n = 2 + Math.floor(rand() * 5);
      const es = Array.from({ length: n }, (_, i) => {
        const points = [1, 5, 10, 20, 50, 100][Math.floor(rand() * 6)];
        return entry(i + 1, points, Math.round(rand() * points * 1.1 * 2) / 2);
      });
      const dropLowest = Math.floor(rand() * 3);
      const dropHighest = Math.floor(rand() * 2);
      const neverDrop = rand() < 0.3 ? [1] : [];
      if (dropLowest === 0 && dropHighest === 0) continue;
      const { kept } = applyDrops(es, { dropLowest, dropHighest, neverDrop });
      expect(ratio(kept)).toBeCloseTo(bruteForce(es, dropLowest, dropHighest, neverDrop), 9);
    }
  });
});
