// Colors: Excel's indexed palette, theme colors and tints.

import { kid, parse } from './xml';

// Excel's built-in palette for `indexed` colors (0-63; 64 = system text, 65 = system background).
const INDEXED = [
  '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333',
];

// Theme color order as cells refer to it: 0 = lt1 (background), 1 = dk1 (text), 2 = lt2, 3 = dk2, then accents and links.
const THEME_ORDER = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
export const DEFAULT_THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'];


// --- colors -------------------------------------------------------------------------------------------------------

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

/** Excel's tint: lighten (tint > 0) or darken (tint < 0) a color's luminance in HLS. */
export function applyTint(hex: string, tint: number): string {
  if (!tint) return hex;
  let [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  if (s === 0) r = g = b = l;
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue(p, q, h + 1 / 3);
    g = hue(p, q, h);
    b = hue(p, q, h - 1 / 3);
  }
  return [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** A <color>, <fgColor>, <bgColor> element as a CSS color, or undefined for "automatic"/none. */
export function colorOf(el: Element | undefined, theme: string[]): string | undefined {
  if (!el || el.getAttribute('auto') === '1') return undefined;
  let hex: string | undefined;
  const rgb = el.getAttribute('rgb');
  const themeIdx = el.getAttribute('theme');
  const indexed = el.getAttribute('indexed');
  if (rgb && /^[0-9A-Fa-f]{6,8}$/.test(rgb)) hex = rgb.slice(-6);
  else if (themeIdx !== null) hex = theme[Number(themeIdx)];
  else if (indexed !== null) {
    const i = Number(indexed);
    if (i === 64 || i === 65) return undefined; // the system text / background colors: the defaults
    hex = INDEXED[i];
  }
  if (!hex) return undefined;
  const tint = Number(el.getAttribute('tint') ?? 0);
  return `#${applyTint(hex.toUpperCase(), Number.isFinite(tint) ? tint : 0)}`;
}

export function readTheme(xml: string | null): string[] {
  if (!xml) return DEFAULT_THEME;
  const doc = parse(xml);
  const scheme = doc.getElementsByTagNameNS('*', 'clrScheme')[0];
  if (!scheme) return DEFAULT_THEME;
  return THEME_ORDER.map((name, i) => {
    const entry = kid(scheme, name);
    const srgb = kid(entry, 'srgbClr')?.getAttribute('val');
    const sys = kid(entry, 'sysClr')?.getAttribute('lastClr');
    return (srgb ?? sys ?? DEFAULT_THEME[i]).toUpperCase();
  });
}
