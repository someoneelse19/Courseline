import { useMemo, type CSSProperties } from 'react';
import { t } from '../../i18n';
import type { CellAnchor, SheetDrawing } from '../../lib/xlsxStyles';
import { renderChartSvg, svgDataUrl } from '../../lib/officeChart';

/** Where each drawn column and row starts and ends, measured from the header cells (so it matches what is drawn). */
export interface GridEdges {
  cols: Map<number, { left: number; width: number }>;
  rows: Map<number, { top: number; height: number }>;
}

/** A cell anchor as a point in the table, in px. Hidden columns and rows count as zero wide. */
function anchorPoint(a: CellAnchor, edges: GridEdges): { x: number; y: number } {
  const edge = <T,>(map: Map<number, T>, index: number, start: (v: T) => number, size: (v: T) => number) => {
    const own = map.get(index);
    if (own) return start(own);
    const after = [...map.keys()].filter((k) => k > index).sort((a, b) => a - b)[0];
    if (after !== undefined) return start(map.get(after)!);
    const last = [...map.values()].pop();
    return last ? start(last) + size(last) : 0;
  };
  const col = edges.cols.get(a.col);
  const row = edges.rows.get(a.row);
  return {
    x: edge(edges.cols, a.col, (v) => v.left, (v) => v.width) + Math.min(a.dx, col?.width ?? a.dx),
    y: edge(edges.rows, a.row, (v) => v.top, (v) => v.height) + Math.min(a.dy, row?.height ?? a.dy),
  };
}

const SHAPE_ALIGN: Record<string, CSSProperties['textAlign']> = { l: 'left', ctr: 'center', r: 'right', just: 'justify' };
const SHAPE_VALIGN: Record<string, CSSProperties['justifyContent']> = { t: 'flex-start', ctr: 'center', b: 'flex-end' };

/** One chart, picture or text box over the sheet. Charts and pictures are images, so nothing in them can run. */
export function SheetDrawingView({ drawing, edges }: { drawing: SheetDrawing; edges: GridEdges }) {
  const from = anchorPoint(drawing.from, edges);
  const to = drawing.to ? anchorPoint(drawing.to, edges) : { x: from.x + (drawing.size?.w ?? 0), y: from.y + (drawing.size?.h ?? 0) };
  const w = Math.round(Math.max(0, to.x - from.x));
  const h = Math.round(Math.max(0, to.y - from.y));
  const src = useMemo(() => (drawing.chart && w > 0 && h > 0 ? svgDataUrl(renderChartSvg(drawing.chart, w, h)) : drawing.src), [drawing, w, h]);
  if (w < 2 || h < 2) return null;
  const box: CSSProperties = { position: 'absolute', left: from.x, top: from.y, width: w, height: h, zIndex: 5 };
  if (drawing.kind === 'shape' && drawing.shape) {
    const s = drawing.shape;
    return (
      <div
        style={{
          ...box,
          background: s.fill && s.fill !== 'none' ? s.fill : undefined,
          border: s.stroke && s.stroke.color !== 'none' ? `${Math.max(1, s.stroke.width)}px ${s.stroke.dash ? 'dashed' : 'solid'} ${s.stroke.color}` : undefined,
          borderRadius: s.ellipse ? '50%' : s.round ? 8 : undefined,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: SHAPE_VALIGN[s.vAlign] ?? 'flex-start',
          padding: '4px 8px',
          overflow: 'hidden',
          color: s.text.color,
          fontSize: `${(s.text.sizePt * 96) / 72}px`,
          fontWeight: s.text.bold ? 700 : undefined,
          fontStyle: s.text.italic ? 'italic' : undefined,
          whiteSpace: 'pre-wrap',
          lineHeight: 1.2,
        }}
      >
        {s.paragraphs.map((p, i) => (
          <p key={i} style={{ textAlign: SHAPE_ALIGN[p.align] ?? 'left', minHeight: '1.2em' }}>
            {p.text}
          </p>
        ))}
      </div>
    );
  }
  if (!src) return null;
  return <img src={src} alt={drawing.name ?? (drawing.kind === 'chart' ? t('Chart') : '')} draggable={false} style={{ ...box, objectFit: drawing.kind === 'image' ? 'fill' : undefined }} />;
}
