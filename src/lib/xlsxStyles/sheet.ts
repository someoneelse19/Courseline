import { parseSqref, type Cfvo, type ConditionalRule } from '../xlsxConditional';
import { DEFAULT_THEME, colorOf } from './colors';
import type { SheetLayout } from './types';
import { kid, kids, parse } from './xml';

// --- each sheet ---------------------------------------------------------------------------------------------------

/** Column letters -> 0-based index ("A" -> 0, "AA" -> 26). */
export function colIndex(letters: string): number {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Excel measures column widths in characters of the default font (about 7 px each, plus 5 px padding).
const charsToPx = (w: number) => Math.round(w * 7 + 5);
const ptToPx = (pt: number) => Math.round((pt * 96) / 72);

/** A sheet's conditional formatting rules (colors resolved against the theme). */
export function readConditionalRules(root: Element, theme: string[]): ConditionalRule[] {
  const rules: ConditionalRule[] = [];
  for (const cf of kids(root, 'conditionalFormatting')) {
    const ranges = parseSqref(cf.getAttribute('sqref') ?? '');
    if (!ranges.length) continue;
    for (const rule of kids(cf, 'cfRule')) {
      const attr = (n: string) => rule.getAttribute(n) ?? undefined;
      const numAttr = (n: string) => (rule.hasAttribute(n) ? Number(rule.getAttribute(n)) : undefined);
      const cfvos = (el: Element | undefined): Cfvo[] => kids(el, 'cfvo').map((v) => ({ type: v.getAttribute('type') ?? 'min', val: v.getAttribute('val') ?? undefined }));
      const scale = kid(rule, 'colorScale');
      const bar = kid(rule, 'dataBar');
      const colors = (el: Element | undefined) => kids(el, 'color').map((c) => colorOf(c, theme) ?? '#FFFFFF');
      rules.push({
        ranges,
        priority: numAttr('priority') ?? 1000,
        stopIfTrue: attr('stopIfTrue') === '1' || attr('stopIfTrue') === 'true',
        type: attr('type') ?? '',
        operator: attr('operator'),
        formulas: kids(rule, 'formula').map((f) => f.textContent ?? ''),
        text: attr('text'),
        dxfId: numAttr('dxfId'),
        colorScale: scale ? { cfvos: cfvos(scale), colors: colors(scale) } : undefined,
        dataBar: bar ? { cfvos: cfvos(bar), color: colors(bar)[0] ?? '#638EC6', showValue: bar.getAttribute('showValue') !== '0' } : undefined,
        rank: numAttr('rank'),
        percent: attr('percent') === '1' || attr('percent') === 'true',
        bottom: attr('bottom') === '1' || attr('bottom') === 'true',
        aboveAverage: attr('aboveAverage') === undefined ? undefined : attr('aboveAverage') !== '0' && attr('aboveAverage') !== 'false',
        equalAverage: attr('equalAverage') === '1' || attr('equalAverage') === 'true',
        stdDev: numAttr('stdDev'),
      });
    }
  }
  return rules.filter((r) => (r.type === 'colorScale' ? !!r.colorScale?.colors.length : r.type === 'dataBar' ? !!r.dataBar : true));
}

export function readSheet(xml: string, maxRows = Infinity, theme: string[] = DEFAULT_THEME): SheetLayout {
  const doc = parse(xml);
  const root = doc.documentElement;
  const view = kid(kid(root, 'sheetViews'), 'sheetView');
  const format = kid(root, 'sheetFormatPr');
  const defaultColChars = Number(format?.getAttribute('defaultColWidth') ?? format?.getAttribute('baseColWidth') ?? NaN);
  const defaultRowPt = Number(format?.getAttribute('defaultRowHeight') ?? 15);
  const cols: SheetLayout['cols'] = new Map();
  for (const c of kids(kid(root, 'cols'), 'col')) {
    const min = Number(c.getAttribute('min'));
    const max = Math.min(Number(c.getAttribute('max')), min + 1000);
    const width = Number(c.getAttribute('width'));
    const hidden = c.getAttribute('hidden') === '1' || c.getAttribute('hidden') === 'true';
    for (let i = min; i <= max; i++) cols.set(i - 1, { widthPx: Number.isFinite(width) && width > 0 ? charsToPx(width) : undefined, hidden: hidden || undefined });
  }
  const rows: SheetLayout['rows'] = new Map();
  const cellStyle: SheetLayout['cellStyle'] = new Map();
  for (const r of kids(kid(root, 'sheetData'), 'row')) {
    const index = Number(r.getAttribute('r')) - 1;
    if (!(index >= 0) || index >= maxRows) continue;
    const ht = Number(r.getAttribute('ht'));
    const hidden = r.getAttribute('hidden') === '1' || r.getAttribute('hidden') === 'true';
    if ((Number.isFinite(ht) && ht > 0) || hidden) rows.set(index, { heightPx: Number.isFinite(ht) && ht > 0 ? ptToPx(ht) : undefined, hidden: hidden || undefined });
    for (const c of kids(r, 'c')) {
      const ref = c.getAttribute('r');
      const s = c.getAttribute('s');
      if (ref && s && s !== '0') cellStyle.set(ref, Number(s));
    }
  }
  return {
    cellStyle,
    cols,
    rows,
    defaultColWidthPx: Number.isFinite(defaultColChars) && defaultColChars > 0 ? charsToPx(defaultColChars) : 64,
    defaultRowHeightPx: ptToPx(Number.isFinite(defaultRowPt) && defaultRowPt > 0 ? defaultRowPt : 15),
    showGridLines: view?.getAttribute('showGridLines') !== '0' && view?.getAttribute('showGridLines') !== 'false',
    conditional: readConditionalRules(root, theme),
    drawings: [],
  };
}
