// The Office theme and DrawingML colors, fills and lines.
import { kid, kids, num, parseXml, val } from './xml';

export interface OfficeTheme {
  /** dk1, lt1, dk2, lt2, accent1..6, hlink, folHlink -> hex RRGGBB. */
  colors: Record<string, string>;
  minorFont: string;
  majorFont: string;
}

const DEFAULT_COLORS: Record<string, string> = {
  dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5',
  accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72',
};
export const DEFAULT_THEME: OfficeTheme = { colors: DEFAULT_COLORS, minorFont: 'Calibri', majorFont: 'Calibri Light' };

export function readOfficeTheme(xml: string | null | undefined): OfficeTheme {
  if (!xml) return DEFAULT_THEME;
  const doc = parseXml(xml);
  const scheme = doc.getElementsByTagNameNS('*', 'clrScheme')[0];
  const colors = { ...DEFAULT_COLORS };
  if (scheme)
    for (const name of Object.keys(DEFAULT_COLORS)) {
      const entry = kid(scheme, name);
      const hex = kid(entry, 'srgbClr')?.getAttribute('val') ?? kid(entry, 'sysClr')?.getAttribute('lastClr');
      if (hex && /^[0-9a-f]{6}$/i.test(hex)) colors[name] = hex.toUpperCase();
    }
  const font = (n: string) => doc.getElementsByTagNameNS('*', n)[0]?.getElementsByTagNameNS('*', 'latin')[0]?.getAttribute('typeface') || undefined;
  return { colors, minorFont: font('minorFont') ?? DEFAULT_THEME.minorFont, majorFont: font('majorFont') ?? DEFAULT_THEME.majorFont };
}

const SCHEME_ALIAS: Record<string, string> = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' };
const PRESET: Record<string, string> = {
  black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', orange: 'FFA500', gray: '808080', grey: '808080',
  darkGray: 'A9A9A9', lightGray: 'D3D3D3', purple: '800080', navy: '000080', teal: '008080', maroon: '800000', lime: '00FF00', cyan: '00FFFF', magenta: 'FF00FF',
};
const SYSTEM: Record<string, string> = { windowText: '000000', window: 'FFFFFF', btnFace: 'F0F0F0', highlight: '0078D7', grayText: '6D6D6D' };

type Rgb = [number, number, number]; // 0..1

const toRgb = (hex: string): Rgb => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const toHex = (c: Rgb) => c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function rgbToHsl([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  return [h, s, l];
}
function hslToRgb([h, s, l]: Rgb): Rgb {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)];
}

/** A color element (srgbClr, schemeClr, sysClr, prstClr, scrgbClr) with its modifiers, as a CSS color. */
export function drawingColor(el: Element | undefined, theme: OfficeTheme): string | undefined {
  if (!el) return undefined;
  let hex: string | undefined;
  const v = el.getAttribute('val') ?? '';
  switch (el.localName) {
    case 'srgbClr':
      hex = /^[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined;
      break;
    case 'schemeClr':
      hex = theme.colors[SCHEME_ALIAS[v] ?? v];
      break;
    case 'sysClr':
      hex = el.getAttribute('lastClr') ?? SYSTEM[v];
      break;
    case 'prstClr':
      hex = PRESET[v];
      break;
    case 'scrgbClr': {
      const c = ['r', 'g', 'b'].map((k) => fromLinear((num(el.getAttribute(k)) ?? 0) / 100000)) as Rgb;
      hex = toHex(c);
      break;
    }
  }
  if (!hex) return undefined;
  let rgb = toRgb(hex);
  let alpha = 1;
  for (const m of el.children) {
    const amount = (num(m.getAttribute('val')) ?? 0) / 100000;
    switch (m.localName) {
      case 'lumMod': {
        const hsl = rgbToHsl(rgb);
        rgb = hslToRgb([hsl[0], hsl[1], Math.min(1, hsl[2] * amount)]);
        break;
      }
      case 'lumOff': {
        const hsl = rgbToHsl(rgb);
        rgb = hslToRgb([hsl[0], hsl[1], Math.min(1, Math.max(0, hsl[2] + amount))]);
        break;
      }
      case 'satMod': {
        const hsl = rgbToHsl(rgb);
        rgb = hslToRgb([hsl[0], Math.min(1, hsl[1] * amount), hsl[2]]);
        break;
      }
      case 'shade':
        rgb = rgb.map((c) => fromLinear(toLinear(c) * amount)) as Rgb;
        break;
      case 'tint':
        rgb = rgb.map((c) => fromLinear(1 - (1 - toLinear(c)) * amount)) as Rgb;
        break;
      case 'alpha':
        alpha = amount;
        break;
    }
  }
  const out = toHex(rgb);
  if (alpha < 1) {
    const [r, g, b] = toRgb(out).map((c) => Math.round(c * 255));
    return `rgba(${r},${g},${b},${Number(alpha.toFixed(3))})`;
  }
  return `#${out}`;
}

const COLOR_TAGS = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr']);
const colorIn = (el: Element | undefined, theme: OfficeTheme) => drawingColor([...(el?.children ?? [])].find((c) => COLOR_TAGS.has(c.localName)), theme);

/** A fill (a:solidFill, a:gradFill, a:pattFill, a:noFill) under `parent`: a CSS color, 'none', or undefined (automatic). */
export function fillOf(parent: Element | undefined, theme: OfficeTheme): string | undefined {
  if (!parent) return undefined;
  if (kid(parent, 'noFill')) return 'none';
  const solid = kid(parent, 'solidFill');
  if (solid) return colorIn(solid, theme);
  const grad = kid(parent, 'gradFill');
  if (grad) {
    const stops = kids(kid(grad, 'gsLst'), 'gs');
    return colorIn(stops[Math.floor(stops.length / 2)] ?? stops[0], theme);
  }
  const patt = kid(parent, 'pattFill');
  if (patt) return colorIn(kid(patt, 'fgClr'), theme);
  return undefined;
}

export interface Stroke {
  color: string; // CSS color, or 'none'
  width: number; // px
  dash?: string; // SVG stroke-dasharray
}

const DASH: Record<string, number[]> = {
  dash: [4, 3], lgDash: [8, 3], sysDash: [3, 1], sysDot: [1, 1], dot: [1, 3], dashDot: [4, 3, 1, 3], lgDashDot: [8, 3, 1, 3],
  lgDashDotDot: [8, 3, 1, 3, 1, 3], sysDashDot: [3, 1, 1, 1], sysDashDotDot: [3, 1, 1, 1, 1, 1],
};

/** The outline (a:ln) of a shape's properties; undefined when the file leaves it automatic. */
export function strokeOf(spPr: Element | undefined, theme: OfficeTheme): Stroke | undefined {
  const ln = kid(spPr, 'ln');
  if (!ln) return undefined;
  const width = ln.hasAttribute('w') ? (num(ln.getAttribute('w')) ?? 9525) / 9525 : undefined;
  const color = fillOf(ln, theme);
  if (color === undefined && width === undefined) return undefined;
  const w = width ?? 1;
  const pattern = DASH[val(ln, 'prstDash') ?? 'solid'];
  return { color: color ?? 'auto', width: w, dash: pattern ? pattern.map((d) => Number((d * Math.max(w, 1)).toFixed(2))).join(' ') : undefined };
}

/** Excel's automatic series colors: the six accents, then darker, then lighter rounds of them. */
export function autoColor(index: number, theme: OfficeTheme): string {
  const accent = theme.colors[`accent${(index % 6) + 1}`];
  const round = Math.floor(index / 6) % 4;
  let rgb = toRgb(accent);
  if (round === 1) rgb = hslToRgb(((h) => [h[0], h[1], h[2] * 0.6])(rgbToHsl(rgb)) as Rgb);
  if (round === 2) rgb = hslToRgb(((h) => [h[0], h[1], h[2] * 0.8 + 0.2])(rgbToHsl(rgb)) as Rgb);
  if (round === 3) rgb = hslToRgb(((h) => [h[0], h[1], h[2] * 0.8])(rgbToHsl(rgb)) as Rgb);
  return `#${toHex(rgb)}`;
}
