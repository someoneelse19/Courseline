import { beforeEach, describe, expect, it } from 'vitest';
import { advance, loadTrail, placeName, saveTrail, type Trail } from './trail';

const s = (key: string, path = `/${key}`) => ({ key, path });
const none: Trail = { steps: [], at: -1 };
const walk = (...keys: string[]) => keys.reduce((tr, k) => advance(tr, s(k), 'PUSH'), none);

describe('advance', () => {
  it('follows links, back and forward', () => {
    const abc = walk('a', 'b', 'c');
    const back = advance(abc, s('b'), 'POP');
    expect(back.at).toBe(1);
    expect(back.steps).toHaveLength(3);
    expect(advance(back, s('c'), 'POP').at).toBe(2);
  });

  it('drops what was ahead when a link is followed after going back', () => {
    const t = advance(advance(walk('a', 'b', 'c'), s('b'), 'POP'), s('d'), 'PUSH');
    expect(t.steps.map((x) => x.key)).toEqual(['a', 'b', 'd']);
  });

  it('swaps the entry on a redirect', () => {
    const t = advance(walk('a', 'b'), s('x'), 'REPLACE');
    expect(t.steps.map((x) => x.key)).toEqual(['a', 'x']);
    expect(t.at).toBe(1);
  });

  it('starts again at an address it does not know, and stays put on a reload', () => {
    const ab = walk('a', 'b');
    expect(advance(ab, s('z'), 'POP')).toEqual({ steps: [s('z')], at: 0 });
    expect(advance(ab, s('b'), 'POP')).toBe(ab);
    // An address typed in the same tab has the router's first key again, but another path.
    expect(advance(ab, s('a', '/other'), 'POP').steps).toHaveLength(1);
  });

  it('keeps the newest 50', () => {
    const t = walk(...Array.from({ length: 60 }, (_, i) => `k${i}`));
    expect(t.steps).toHaveLength(50);
    expect(t.steps[t.at].key).toBe('k59');
  });
});

describe('saved trail', () => {
  beforeEach(() => sessionStorage.clear());
  it('survives a reload, and a broken one is ignored', () => {
    const t = walk('a', 'b');
    saveTrail(t);
    expect(loadTrail()).toEqual(t);
    sessionStorage.setItem('courseline.trail', '{"at":0,"steps":[1]}');
    expect(loadTrail()).toEqual(none);
  });
});

describe('placeName', () => {
  it('names a screen, and only says Back for another course', () => {
    expect(placeName('/', '/courses/1/assignments/5')).toBe('Dashboard');
    expect(placeName('/calendar?view=week', '/courses/1/assignments/5')).toBe('Calendar');
    expect(placeName('/courses/1/grades', '/courses/1/assignments/5')).toBe('Grades');
    expect(placeName('/courses/1?page=intro', '/courses/1/assignments/5')).toBe('Pages');
    expect(placeName('/courses/1/assignments/5', '/courses/1/discussions/2')).toBe('Assignment');
    expect(placeName('/courses/2/grades', '/courses/1/assignments/5')).toBe('Back');
    expect(placeName('/groups/3', '/groups/3/discussions/2')).toBe('Back');
  });
});
