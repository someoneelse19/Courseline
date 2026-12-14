// Writing SVG text: escaping, measuring and wrapping.
import type { Stroke } from './theme';
import type { TextStyle } from './model';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const px = (pt: number) => (pt * 96) / 72;
export const r2 = (n: number) => Math.round(n * 100) / 100;
/** Text width, estimated (an SVG shown as an image cannot be measured): about half an em per character. */
export function textWidth(s: string, style: TextStyle): number {
  let w = 0;
  for (const ch of s) w += /[ il.,:;'|!]/.test(ch) ? 0.28 : /[mwMW@]/.test(ch) ? 0.85 : /[A-Z0-9]/.test(ch) ? 0.6 : 0.52;
  return w * px(style.sizePt) * (style.bold ? 1.06 : 1);
}
export const lineHeight = (style: TextStyle) => px(style.sizePt) * 1.25;

export class Svg {
  parts: string[] = [];
  constructor(private font: string) {}
  rect(x: number, y: number, w: number, h: number, fill: string, stroke?: Stroke) {
    if (w <= 0 || h <= 0) return;
    this.parts.push(`<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" fill="${esc(fill)}"${this.strokeAttrs(stroke)}/>`);
  }
  line(x1: number, y1: number, x2: number, y2: number, stroke: Stroke) {
    if (stroke.color === 'none') return;
    this.parts.push(`<line x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}"${this.strokeAttrs(stroke)}/>`);
  }
  path(d: string, fill: string, stroke?: Stroke, extra = '') {
    this.parts.push(`<path d="${d}" fill="${esc(fill)}"${this.strokeAttrs(stroke)}${extra}/>`);
  }
  strokeAttrs(s?: Stroke) {
    if (!s || s.color === 'none' || s.width <= 0) return '';
    return ` stroke="${esc(s.color)}" stroke-width="${r2(s.width)}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round"`;
  }
  text(x: number, y: number, s: string, style: TextStyle, anchor: 'start' | 'middle' | 'end' = 'middle', rotate = 0) {
    if (!s) return;
    const size = px(style.sizePt);
    const transform = rotate ? ` transform="rotate(${rotate} ${r2(x)} ${r2(y)})"` : '';
    this.parts.push(
      `<text x="${r2(x)}" y="${r2(y + size * 0.35)}" font-size="${r2(size)}" fill="${esc(style.color)}" text-anchor="${anchor}"${style.bold ? ' font-weight="700"' : ''}${style.italic ? ' font-style="italic"' : ''}${transform}>${esc(s)}</text>`,
    );
  }
  done(w: number, h: number) {
    const family = `'${this.font.replace(/['"<>&]/g, '')}', Aptos, Calibri, Carlito, 'Helvetica Neue', Arial, sans-serif`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(w)}" height="${r2(h)}" viewBox="0 0 ${r2(w)} ${r2(h)}" font-family="${esc(family)}">${this.parts.join('')}</svg>`;
  }
}

/** Split text into lines that fit `width` (by words; a single long word stays whole). */
export function wrap(text: string, style: TextStyle, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && textWidth(next, style) > width) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** An SVG string as something an <img> can show. */
export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
