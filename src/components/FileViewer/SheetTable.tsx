import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { t } from '../../i18n';
import type { CellStyle, SheetLayout } from '../../lib/xlsxStyles';
import { evaluateConditionalFormats, type CellValue, type ConditionalResult } from '../../lib/xlsxConditional';
import { type GridEdges, SheetDrawingView } from './SheetDrawing';

export const MAX_SHEET_ROWS = 2000;

const MAX_SHEET_COLS = 200;

const ALIGN: Record<string, CSSProperties['textAlign']> = { left: 'left', center: 'center', centerContinuous: 'center', right: 'right', justify: 'justify', fill: 'left', distributed: 'justify' };
const VALIGN: Record<string, CSSProperties['verticalAlign']> = { top: 'top', center: 'middle', bottom: 'bottom', justify: 'middle', distributed: 'middle' };

/** A cell's formatting as inline CSS. Numbers align right and text left when the file does not say otherwise. */
function cellCss(style: CellStyle | undefined, isNumber: boolean, gridLines: boolean): CSSProperties {
  const grid = gridLines ? '1px solid #e2e2e2' : 'none';
  const s = style ?? {};
  return {
    backgroundColor: s.bg,
    color: s.color ?? '#000000',
    fontWeight: s.bold ? 700 : undefined,
    fontStyle: s.italic ? 'italic' : undefined,
    textDecoration: [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
    fontSize: s.fontSizePt ? `${(s.fontSizePt * 96) / 72}px` : undefined,
    fontFamily: s.fontName ? `"${s.fontName.replace(/"/g, '')}", Calibri, Carlito, Arial, sans-serif` : undefined,
    textAlign: (s.hAlign && ALIGN[s.hAlign]) || (isNumber ? 'right' : 'left'),
    verticalAlign: (s.vAlign && VALIGN[s.vAlign]) || 'bottom',
    whiteSpace: s.wrap ? 'pre-wrap' : 'pre',
    paddingLeft: s.indent ? `${4 + s.indent * 9}px` : undefined,
    borderTop: s.borders?.top ?? grid,
    borderRight: s.borders?.right ?? grid,
    borderBottom: s.borders?.bottom ?? grid,
    borderLeft: s.borders?.left ?? grid,
  };
}

/** A cell's value for conditional formatting: numbers (dates as Excel's serial numbers), text, booleans. */
function cellValue(cell: import('xlsx').CellObject | undefined): CellValue {
  if (!cell || cell.t === 'e' || cell.t === 'z') return null;
  if (cell.v instanceof Date) return cell.v.getTime() / 86400000 + 25569 - cell.v.getTimezoneOffset() / 1440;
  return cell.v as CellValue;
}

/** A cell's own style with what its conditional formats change. */
function withConditional(style: CellStyle | undefined, cf: ConditionalResult | undefined): CellStyle | undefined {
  if (!cf) return style;
  return { ...style, bg: cf.bg ?? style?.bg, color: cf.color ?? style?.color, bold: cf.bold ?? style?.bold, italic: cf.italic ?? style?.italic, strike: cf.strike ?? style?.strike, underline: cf.underline ?? style?.underline };
}

/**
 * The sheet as a real table, drawn from SheetJS's values (cell.w is the text as Excel shows it) and the formatting
 * read from the file (lib/xlsxStyles.ts): fills, fonts, borders, alignment, widths, merged cells, hidden rows and
 * columns, gridlines and conditional formatting; then its charts, pictures and text boxes on top, each placed on the
 * cells it is anchored to. Built as elements, never as HTML, so nothing in the file can run in the page.
 */
export function SheetTable({ xlsx, ws, layout, xfs, dxfs = [] }: { xlsx: typeof import('xlsx'); ws: import('xlsx').WorkSheet; layout: SheetLayout | null; xfs: CellStyle[]; dxfs?: CellStyle[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<GridEdges | null>(null);
  const ref = ws['!ref'];
  const drawings = layout?.drawings ?? [];
  const range = ref ? xlsx.utils.decode_range(ref) : { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
  const defaultRow = layout?.defaultRowHeightPx ?? 20;
  const defaultCol = layout?.defaultColWidthPx ?? 64;
  // The grid reaches far enough to hold every drawing (a chart below the data sits on empty rows), plus one.
  const drawingRows = drawings.map((d) => (d.to ? d.to.row : d.from.row + Math.ceil(((d.size?.h ?? 0) + d.from.dy) / defaultRow)) + 1);
  const drawingCols = drawings.map((d) => (d.to ? d.to.col : d.from.col + Math.ceil(((d.size?.w ?? 0) + d.from.dx) / defaultCol)) + 1);
  const lastRow = Math.min(Math.max(range.e.r, ...drawingRows), range.s.r + MAX_SHEET_ROWS - 1);
  const lastCol = Math.min(Math.max(range.e.c, ...drawingCols), MAX_SHEET_COLS - 1);
  const firstRow = 0;
  const firstCol = 0;
  const gridLines = layout?.showGridLines ?? true;

  const conditional = useMemo(() => {
    if (!layout?.conditional.length) return new Map<string, ConditionalResult>();
    const at = (r: number, c: number) => cellValue(ws[xlsx.utils.encode_cell({ r, c })] as import('xlsx').CellObject | undefined);
    return evaluateConditionalFormats(layout.conditional, dxfs, at, { rows: lastRow + 1, cols: lastCol + 1 });
  }, [xlsx, ws, layout, dxfs, lastRow, lastCol]);

  // Drawings are placed from the header cells' measured positions: a column's real width can differ from the
  // file's (fonts, borders), and a drawing anchored to a cell should stay on it.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !drawings.length) return;
    const measure = () => {
      const cols = new Map<number, { left: number; width: number }>();
      const rows = new Map<number, { top: number; height: number }>();
      wrap.querySelectorAll<HTMLElement>('th[data-col]').forEach((th) => cols.set(Number(th.dataset.col), { left: th.offsetLeft, width: th.offsetWidth }));
      wrap.querySelectorAll<HTMLElement>('th[data-row]').forEach((th) => rows.set(Number(th.dataset.row), { top: (th.parentElement as HTMLElement).offsetTop, height: (th.parentElement as HTMLElement).offsetHeight }));
      setEdges({ cols, rows });
    };
    measure();
    const table = wrap.querySelector('table');
    if (!table || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    return () => observer.disconnect();
  }, [ws, layout, drawings.length]);

  if (!ref && !drawings.length) return <p className="p-4 text-sm text-muted">{t('This sheet is empty.')}</p>;

  // Merged cells: the top-left one spans, the others are not drawn.
  const span = new Map<string, { rows: number; cols: number }>();
  const covered = new Set<string>();
  for (const m of ws['!merges'] ?? []) {
    span.set(`${m.s.r}:${m.s.c}`, { rows: m.e.r - m.s.r + 1, cols: m.e.c - m.s.c + 1 });
    for (let r = m.s.r; r <= m.e.r; r++) for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) covered.add(`${r}:${c}`);
  }
  const cols: number[] = [];
  for (let c = firstCol; c <= lastCol; c++) if (!layout?.cols.get(c)?.hidden && !ws['!cols']?.[c]?.hidden) cols.push(c);
  const rows: number[] = [];
  for (let r = firstRow; r <= lastRow; r++) if (!layout?.rows.get(r)?.hidden && !ws['!rows']?.[r]?.hidden) rows.push(r);
  const widthOf = (c: number) => layout?.cols.get(c)?.widthPx ?? (ws['!cols']?.[c]?.wpx ? Math.round(ws['!cols'][c].wpx!) : defaultCol);
  // A spreadsheet is drawn as paper (light in both themes), so its headers keep fixed light grays.
  const header = 'sticky bg-neutral-100 px-1.5 text-center text-[11px] font-normal text-neutral-500 border border-neutral-300';

  return (
    <div ref={wrapRef} className="relative w-max">
      <table className="border-separate text-[14.67px] leading-tight" style={{ borderSpacing: 0, fontFamily: 'Calibri, Carlito, Arial, sans-serif', tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: 40 }} />
          {cols.map((c) => (
            <col key={c} style={{ width: widthOf(c) }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className={`${header} left-0 top-0 z-20`} />
            {cols.map((c) => (
              <th key={c} data-col={c} className={`${header} top-0 z-10`}>
                {xlsx.utils.encode_col(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r} style={{ height: layout?.rows.get(r)?.heightPx ?? defaultRow }}>
              <th data-row={r} className={`${header} left-0 z-10`}>
                {r + 1}
              </th>
              {cols.map((c) => {
                const key = `${r}:${c}`;
                if (covered.has(key)) return null;
                const address = xlsx.utils.encode_cell({ r, c });
                const cell = ws[address] as import('xlsx').CellObject | undefined;
                const cf = conditional.get(key);
                const style = withConditional(xfs[layout?.cellStyle.get(address) ?? 0], cf);
                const text = cf?.hideValue ? '' : cell ? (cell.w ?? (cell.v instanceof Date ? cell.v.toLocaleDateString() : String(cell.v ?? ''))) : '';
                const link = cell?.l?.Target && /^https?:\/\//i.test(cell.l.Target) ? cell.l.Target : null;
                const sp = span.get(key);
                const bar: CSSProperties | undefined = cf?.bar
                  ? {
                      backgroundImage: `linear-gradient(to right, ${cf.bar.color}, ${cf.bar.color}33)`,
                      backgroundSize: `${(cf.bar.length * 100).toFixed(1)}% 76%`,
                      backgroundPosition: 'left 2px center',
                      backgroundRepeat: 'no-repeat',
                    }
                  : undefined;
                return (
                  <td key={c} rowSpan={sp?.rows} colSpan={sp?.cols} style={{ ...cellCss(style, cell?.t === 'n', gridLines), ...bar, overflow: 'hidden', padding: '1px 4px' }}>
                    {link ? (
                      <a href={link} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: style?.color ?? '#0563C1' }}>
                        {text}
                      </a>
                    ) : (
                      text
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {edges && drawings.map((d, i) => <SheetDrawingView key={i} drawing={d} edges={edges} />)}
    </div>
  );
}
