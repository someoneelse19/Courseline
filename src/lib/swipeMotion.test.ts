import { describe, expect, it } from 'vitest';
import { armedSide, buttonFit, buttonsIn, calmed, settleSpring, stretch, unstretch, OPEN, project, resist, rowRelease, springStep, SWIPE, trackpadPull, unresist, velocityOf } from './swipeMotion';

/** A phone's row, let go; what is not said is a swipe from closed, by a finger. */
const letGo = (x: number, v = 0, more: Partial<Parameters<typeof rowRelease>[0]> = {}) => rowRelease({ x, v, from: 0, width: 390, armed: null, flings: true, ...more });

describe('where a released row goes', () => {
  it('opens on a short quick flick, and closes after a longer slow drag', () => {
    expect(letGo(-20, -600)).toBe('left');
    expect(letGo(20, 600)).toBe('right');
    expect(letGo(-50)).toBeNull();
    expect(letGo(-100)).toBe('left');
    expect(letGo(100)).toBe('right');
  });

  it('closes on a flick back, from fully open and even from armed, and never opens the other side', () => {
    expect(letGo(-140, 500, { from: -OPEN })).toBeNull();
    expect(letGo(-250, 500, { armed: 'left' })).toBeNull();
    expect(letGo(30, 2000, { from: -OPEN })).toBeNull();
  });

  it('does the first action when let go armed, or on a long fast swipe', () => {
    expect(letGo(-210, 0, { armed: 'left' })).toBe('fullLeft');
    expect(letGo(-170, -900)).toBe('fullLeft');
    expect(letGo(200, 0, { armed: 'right' })).toBe('fullRight');
    expect(letGo(170, 900)).toBe('fullRight');
  });

  it('only opens on a light flick, even of an open row, and on a trackpad', () => {
    expect(letGo(-40, -3000)).toBe('left');
    expect(letGo(-165, -2000, { from: -OPEN })).toBe('left'); // it was open already
    expect(letGo(-170, -200)).toBe('left'); // far, but not fast
    expect(letGo(-170, -900, { flings: false })).toBe('left');
  });
});

describe('arming', () => {
  it('arms past half the width, and holds on until a little before it', () => {
    expect(armedSide(-190, 390, null, true)).toBeNull();
    expect(armedSide(-195, 390, null, true)).toBe('left');
    expect(armedSide(-180, 390, 'left', true)).toBe('left');
    expect(armedSide(-170, 390, 'left', true)).toBeNull();
    expect(armedSide(-300, 390, null, false)).toBeNull(); // turned off
    expect(armedSide(195, 390, null, false)).toBe('right');
  });

  it("takes a trackpad's own distances", () => {
    expect(armedSide(-OPEN - 30, 390, null, true, 30)).toBe('left');
    expect(armedSide(-OPEN - 20, 390, 'left', true, 30)).toBe('left');
    expect(armedSide(-OPEN - 20, 390, null, true, 30)).toBeNull();
    expect(armedSide(OPEN + 40, 390, null, true, 60)).toBeNull();
  });

  it('leaves room past the open buttons on a narrow row', () => {
    expect(armedSide(-OPEN - 20, 280, null, true)).toBeNull();
    expect(armedSide(-OPEN - SWIPE.armPast, 280, null, true)).toBe('left');
  });
});

describe('the buttons beside a row', () => {
  it('come in one after the other, whole once the row is open, and never reach into the row', () => {
    expect(buttonsIn(0)).toEqual([0, 0]);
    const [edge, inner] = buttonsIn(60);
    expect(edge).toBeGreaterThan(inner);
    expect(inner).toBeGreaterThan(0);
    expect(buttonsIn(OPEN)).toEqual([1, 1]);
    const innerCenter = SWIPE.gap * 2 + SWIPE.button * 1.5;
    expect(buttonFit(OPEN, innerCenter)).toBeGreaterThan(1);
    expect(buttonFit(innerCenter - 20, innerCenter)).toBe(0);
  });
});

describe('motion', () => {
  it('springs to its target without passing it, at any frame rate', () => {
    for (const dt of [1 / 120, 1 / 60, 0.032]) {
      for (const spring of [SWIPE.settle, SWIPE.reduced]) {
        const s = { x: -OPEN, v: 0 };
        let time = 0;
        while (!springStep(s, 0, dt, spring)) {
          expect(s.x).toBeLessThan(1);
          time += dt;
          expect(time).toBeLessThan(1);
        }
      }
    }
  });

  it('goes on at the speed it was let go with', () => {
    const s = { x: -50, v: -1000 };
    springStep(s, -OPEN, 0.008, SWIPE.settle);
    expect(s.x).toBeLessThan(-57);
  });

  it('holds back more and more past a limit, and is grabbed where it is', () => {
    expect(resist(10, 390)).toBeCloseTo(5.4, 1);
    expect(resist(200, 390)).toBeLessThan(2 * resist(100, 390));
    expect(resist(1e6, 390)).toBeLessThan(390);
    expect(unresist(resist(120, 390), 390)).toBeCloseTo(120);
  });

  it('projects a flick, and reads its speed from the last moments only', () => {
    expect(project(0, 1000)).toBeCloseTo(499);
    expect(velocityOf([{ t: 0, x: 0 }, { t: 300, x: 500 }, { t: 350, x: 525 }, { t: 400, x: 550 }])).toBeCloseTo(500);
    expect(velocityOf([{ t: 0, x: 0 }, { t: 400, x: 80 }])).toBe(0);
  });
});

describe("a trackpad's flick", () => {
  /** Swipes left in steps of [px, px/s]. */
  const swipe = (...steps: [number, number][]) => steps.reduce((row, [px, speed]) => trackpadPull(row.pull, -px, -speed, row.flung), { pull: 0, flung: false });

  it('takes a row no further than its buttons, while fingers in control take it all the way', () => {
    expect(swipe([60, 4000], [90, 5000], [80, 4500], [60, 1500])).toEqual({ pull: -OPEN, flung: true });
    expect(swipe([60, 1500], [60, 1600], [50, 1200]).pull).toBe(-170);
  });

  it('goes on once the fingers slow down, from where the row is, and back at any speed', () => {
    expect(swipe([200, 5000], [10, 400], [10, 900]).pull).toBe(-OPEN - 20);
    expect(swipe([200, 5000], [-40, -5000]).pull).toBe(-OPEN + 40);
  });

  it('starts the spring no faster than reaches its place without passing it', () => {
    const s = { x: -60, v: calmed(-60, -20000, -OPEN, SWIPE.settle.response) };
    let furthest = 0;
    for (let i = 0; i < 200; i++) {
      springStep(s, -OPEN, 0.008, SWIPE.settle);
      furthest = Math.min(furthest, s.x);
    }
    expect(furthest).toBeGreaterThan(-OPEN - 1);
    expect(calmed(-155, -20000, -OPEN, 0.35)).toBe(0); // away from its place
  });
});

describe("WhatsApp's dynamics", () => {
  it('stretches past the long-swipe point on a log curve, and is grabbed where it is', () => {
    const A = 206.7;
    for (const [x, shown] of [[100, 100], [250, 219.8], [300, 232.4], [390, 250.5]]) expect(stretch(x, A)).toBeCloseTo(shown, 1);
    expect(unstretch(stretch(330, A), A)).toBeCloseTo(330);
  });

  it('opens past 55% of its open width when let go slowly, and on any flick of 50 px/s', () => {
    expect(letGo(-0.54 * OPEN)).toBeNull();
    expect(letGo(-0.56 * OPEN)).toBe('left');
    expect(letGo(-5, -50)).toBe('left');
    expect(letGo(-OPEN + 10, 50, { from: -OPEN })).toBeNull();
    expect(letGo(-0.56 * OPEN, 60)).toBeNull(); // flicked back
  });

  it('settles as WhatsApp does: critically damped, 0.3 to 0.8 s by speed, a fast flick near its place passing it once', () => {
    // From the spec: start, target, speed, then the offset at 0.05, 0.1 and 0.2 s, and the furthest it goes.
    const cases = [
      [100, 148, 0, 105.5, 115.4, 132.2, 148],
      [100, 148, 300, 116.8, 130.4, 143.4, 148],
      [120, 148, 800, 143.0, 148.8, 149.2, 149.6],
      [60, 0, 0, 53.1, 40.8, 19.7, 0],
      [60, 0, -400, 38.5, 21.7, 5.7, 0],
    ];
    for (const [x, target, v, ...expected] of cases) {
      const spring = settleSpring(x, v, target);
      const s = { x, v };
      const seen: number[] = [];
      let furthest = x;
      for (let i = 1; i <= 200; i++) {
        springStep(s, target, 0.005, spring);
        furthest = target > x ? Math.max(furthest, s.x) : Math.min(furthest, s.x);
        if (i === 10 || i === 20 || i === 40) seen.push(s.x);
      }
      [...seen, furthest].forEach((at, k) => expect(Math.abs(at - expected[k])).toBeLessThan(0.15));
    }
  });
});
