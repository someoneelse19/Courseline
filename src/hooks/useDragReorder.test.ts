import { describe, expect, it } from 'vitest';
import { edgeScroll, moveItem } from './useDragReorder';

describe('moveItem', () => {
  it('moves an item down and up, the item ending up at the target index', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('moves one place, as the up and down buttons do', () => {
    expect(moveItem(['a', 'b', 'c'], 1, 0)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 2)).toEqual(['a', 'c', 'b']);
  });

  it('returns a copy, and leaves the input alone', () => {
    const list = ['a', 'b'];
    const next = moveItem(list, 0, 1);
    expect(next).not.toBe(list);
    expect(list).toEqual(['a', 'b']);
  });

  it('returns the same order when from equals to, or an index is out of range', () => {
    expect(moveItem(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], -1, 0)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], 0, 2)).toEqual(['a', 'b']);
    expect(moveItem([], 0, 0)).toEqual([]);
  });
});

describe('edgeScroll', () => {
  it('scrolls only near the top or bottom of the area, faster closer to the edge', () => {
    expect(edgeScroll(400, 0, 800)).toBe(0);
    expect(edgeScroll(10, 0, 800)).toBeLessThan(0);
    expect(edgeScroll(790, 0, 800)).toBeGreaterThan(0);
    expect(edgeScroll(790, 0, 800)).toBeGreaterThan(edgeScroll(760, 0, 800));
  });
});
