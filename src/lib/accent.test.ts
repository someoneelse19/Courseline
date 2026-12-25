import { afterEach, describe, expect, it } from 'vitest';
import { ACCENT_PRESETS, ACCENT_SHADES, DEFAULT_ACCENT, accentShown, accentVars, applyAccent, contrast, isHex } from './accent';

afterEach(() => document.documentElement.removeAttribute('style'));

const channels = (v: string) => v.split(' ').map(Number);
const luminance = ([r, g, b]: number[]) => {
  const c = [r, g, b].map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

const WHITE = [255, 255, 255];
const PAGE = [242, 242, 247]; // --ui-page in index.css
// Shades 400, 300 and 950 of Green before its buttons and links were darkened to 4.5.
const GREEN_BEFORE = ['83 232 138', '146 240 181', '11 78 35'];

describe('accentVars', () => {
  it('produces all 11 shades as "r g b" triples', () => {
    const vars = accentVars('#ea580c');
    expect(Object.keys(vars)).toHaveLength(ACCENT_SHADES.length);
    for (const v of Object.values(vars)) expect(v).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
  });

  it('uses the chosen color itself as shade 600 when it reads', () => {
    expect(accentVars('#9333ea')['--accent-600']).toBe('147 51 234');
  });

  it('runs from light (50) to dark (950)', () => {
    const vars = accentVars('#2563eb');
    const lum = ACCENT_SHADES.map((s) => luminance(channels(vars[`--accent-${s}`])));
    expect([...lum].sort((a, b) => b - a)).toEqual(lum);
  });

  it.each(['#facc15', '#ffffff', '#00ffff', '#16a34a'])('darkens %s until white text on it, and a link in it, read', (hex) => {
    const shade600 = channels(accentVars(hex)['--accent-600']);
    expect(contrast(shade600, WHITE)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(shade600, PAGE)).toBeGreaterThanOrEqual(4.5);
  });

  it('leaves the shades of dark mode links and tints as they were for a darkened color', () => {
    const vars = accentVars('#16a34a');
    expect([vars['--accent-400'], vars['--accent-300'], vars['--accent-950']]).toEqual(GREEN_BEFORE);
  });
});

describe('applyAccent', () => {
  const root = () => document.documentElement.style;

  it('sets the CSS variables for a custom color and returns them', () => {
    const vars = applyAccent('#ea580c');
    expect(vars).not.toBeNull();
    expect(root().getPropertyValue('--accent-600')).toBe(vars!['--accent-600']);
  });

  it('clears the overrides for null and for the default color', () => {
    applyAccent('#ea580c');
    expect(applyAccent(null)).toBeNull();
    expect(root().getPropertyValue('--accent-600')).toBe('');
    applyAccent('#ea580c');
    applyAccent(DEFAULT_ACCENT);
    expect(root().getPropertyValue('--accent-600')).toBe('');
  });
});

describe('presets', () => {
  it('the first preset is the default and every preset is a valid hex', () => {
    expect(ACCENT_PRESETS[0].hex).toBe(DEFAULT_ACCENT);
    for (const p of ACCENT_PRESETS) expect(isHex(p.hex)).toBe(true);
  });
  // The tint is behind a chosen sidebar item and a "New" label; the dark grays are a card and a raised area in dark mode.
  it.each(ACCENT_PRESETS)('$name reads in light and dark mode', ({ hex }) => {
    const vars = accentVars(hex);
    const shade = (n: number) => channels(vars[`--accent-${n}`]);
    const pairs: [string, number[], number[]][] = [
      ['white on a button', WHITE, shade(600)],
      ['white on a pressed button', WHITE, shade(700)],
      ['a link on the page', shade(600), PAGE],
      ['text on the tint', shade(700), shade(50)],
      ['a dark mode link on a card', shade(400), [28, 28, 30]],
      ['a dark mode link on a raised area', shade(400), [44, 44, 46]],
      ['dark mode text on the tint', shade(300), shade(950)],
    ];
    expect(pairs.filter(([, a, b]) => contrast(a, b) < 4.5).map(([what]) => what)).toEqual([]);
  });
  it('a preset looks in Settings as it does in the app', () => {
    for (const p of ACCENT_PRESETS) expect(accentShown(p.hex)).toBe(`rgb(${accentVars(p.hex)['--accent-600']})`);
    expect(accentShown(DEFAULT_ACCENT)).toBe('rgb(37 99 235)');
  });
  it('isHex rejects anything else', () => {
    for (const bad of ['red', '#fff', '#12345', '#1234567', null, 5]) expect(isHex(bad)).toBe(false);
  });
});
