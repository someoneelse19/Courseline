import { colorOf } from './colors';
import type { CellStyle } from './types';
import { kid, kids, parse } from './xml';

// --- styles.xml ---------------------------------------------------------------------------------------------------

const BORDER_WIDTH: Record<string, string> = { thin: '1px solid', hair: '1px solid', dotted: '1px dotted', dashed: '1px dashed', dashDot: '1px dashed', dashDotDot: '1px dotted', medium: '2px solid', mediumDashed: '2px dashed', mediumDashDot: '2px dashed', mediumDashDotDot: '2px dotted', slantDashDot: '2px dashed', thick: '3px solid', double: '3px double' };

export function readStyles(stylesXml: string | null, theme: string[]): CellStyle[] {
  if (!stylesXml) return [];
  const doc = parse(stylesXml);
  const root = doc.documentElement;

  const fonts = kids(kid(root, 'fonts'), 'font').map((f) => {
    const val = (n: string) => kid(f, n);
    const on = (n: string) => !!val(n) && val(n)!.getAttribute('val') !== '0' && val(n)!.getAttribute('val') !== 'false';
    const size = Number(val('sz')?.getAttribute('val'));
    return {
      bold: on('b') || undefined,
      italic: on('i') || undefined,
      underline: (!!val('u') && val('u')!.getAttribute('val') !== 'none') || undefined,
      strike: on('strike') || undefined,
      fontSizePt: Number.isFinite(size) && size > 0 ? size : undefined,
      fontName: val('name')?.getAttribute('val') ?? undefined,
      color: colorOf(val('color'), theme),
    };
  });

  const fills = kids(kid(root, 'fills'), 'fill').map((f) => {
    const pattern = kid(f, 'patternFill');
    if (pattern) {
      const type = pattern.getAttribute('patternType') ?? 'none';
      if (type === 'none' || type === 'gray125') return undefined;
      return colorOf(kid(pattern, 'fgColor'), theme) ?? colorOf(kid(pattern, 'bgColor'), theme);
    }
    const gradient = kid(f, 'gradientFill');
    return gradient ? colorOf(kid(kid(gradient, 'stop'), 'color'), theme) : undefined;
  });

  const borders = kids(kid(root, 'borders'), 'border').map((b) => {
    const out: CellStyle['borders'] = {};
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const el = kid(b, side);
      const style = el?.getAttribute('style');
      if (!el || !style || style === 'none') continue;
      out[side] = `${BORDER_WIDTH[style] ?? '1px solid'} ${colorOf(kid(el, 'color'), theme) ?? '#000000'}`;
    }
    return Object.keys(out).length ? out : undefined;
  });

  return kids(kid(root, 'cellXfs'), 'xf').map((xf) => {
    const num = (n: string) => Number(xf.getAttribute(n) ?? 0);
    const font = fonts[num('fontId')] ?? {};
    const align = kid(xf, 'alignment');
    const style: CellStyle = { ...font, bg: fills[num('fillId')], borders: borders[num('borderId')] };
    if (align) {
      style.hAlign = align.getAttribute('horizontal') ?? undefined;
      style.vAlign = align.getAttribute('vertical') ?? undefined;
      style.wrap = align.getAttribute('wrapText') === '1' || align.getAttribute('wrapText') === 'true' || undefined;
      const indent = Number(align.getAttribute('indent'));
      style.indent = indent > 0 ? indent : undefined;
    }
    return Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as CellStyle;
  });
}

/** The differential formats (<dxfs>) conditional rules point at: fill, font color and font style. */
export function readDxfs(stylesXml: string | null, theme: string[]): CellStyle[] {
  if (!stylesXml) return [];
  const root = parse(stylesXml).documentElement;
  return kids(kid(root, 'dxfs'), 'dxf').map((d) => {
    const font = kid(d, 'font');
    const flag = (n: string) => {
      const e = kid(font, n);
      return e ? e.getAttribute('val') !== '0' && e.getAttribute('val') !== 'false' : undefined;
    };
    const pattern = kid(kid(d, 'fill'), 'patternFill');
    // In a dxf, a solid fill's color is usually its bgColor (fgColor in some files).
    const bg = pattern && pattern.getAttribute('patternType') !== 'none' ? (colorOf(kid(pattern, 'bgColor'), theme) ?? colorOf(kid(pattern, 'fgColor'), theme)) : undefined;
    const style: CellStyle = { bg, color: colorOf(kid(font, 'color'), theme), bold: flag('b'), italic: flag('i'), strike: flag('strike'), underline: kid(font, 'u') ? kid(font, 'u')!.getAttribute('val') !== 'none' : undefined };
    return Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as CellStyle;
  });
}
