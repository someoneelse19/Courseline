// Drawing one series: its colors, markers, labels and legend key, and the pie.
import { autoColor, type OfficeTheme, type Stroke } from './theme';
import { formatNumber } from './numberFormat';
import type { DataLabels, Marker, Plot, Series } from './model';
import { esc, r2, type Svg } from './svg';

export interface LegendItem {
  label: string;
  fill?: string;
  stroke?: Stroke;
  marker?: Marker | null;
  line: boolean;
}

export function seriesFill(s: Series, plot: Plot, theme: OfficeTheme, point?: number): string {
  if (point !== undefined) {
    const own = s.pointFills.get(point);
    if (own) return own;
    if (plot.varyColors) return autoColor(point, theme);
  }
  return s.fill && s.fill !== 'none' ? s.fill : s.fill === 'none' ? 'none' : autoColor(s.index, theme);
}
export function seriesStroke(s: Series, theme: OfficeTheme): Stroke {
  const auto = autoColor(s.index, theme);
  const st = s.stroke;
  if (!st) return { color: auto, width: 3 };
  return { ...st, color: st.color === 'auto' ? auto : st.color, width: st.width || 3 };
}

export function drawMarker(svg: Svg, x: number, y: number, m: Marker, color: string) {
  const r = Math.max(2, m.size * 0.65);
  const fill = m.fill && m.fill !== 'auto' ? m.fill : color;
  const stroke: Stroke = { color: m.stroke && m.stroke !== 'auto' ? m.stroke : color, width: 1 };
  switch (m.symbol) {
    case 'square':
      return svg.rect(x - r, y - r, 2 * r, 2 * r, fill, stroke);
    case 'diamond':
      return svg.path(`M${r2(x)} ${r2(y - r)}L${r2(x + r)} ${r2(y)}L${r2(x)} ${r2(y + r)}L${r2(x - r)} ${r2(y)}Z`, fill, stroke);
    case 'triangle':
      return svg.path(`M${r2(x)} ${r2(y - r)}L${r2(x + r)} ${r2(y + r)}L${r2(x - r)} ${r2(y + r)}Z`, fill, stroke);
    case 'x':
    case 'star':
    case 'plus':
      svg.line(x - r, y - r, x + r, y + r, stroke);
      return svg.line(x - r, y + r, x + r, y - r, stroke);
    case 'dash':
      return svg.line(x - r, y, x + r, y, { ...stroke, width: 2 });
    default:
      svg.parts.push(`<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="${esc(fill)}"${svg.strokeAttrs(stroke)}/>`);
  }
}

export function labelText(s: Series, i: number, v: number, total: number, opts: DataLabels): string {
  const parts: string[] = [];
  if (opts.showSerName) parts.push(s.name);
  if (opts.showCatName) parts.push(s.categories[i] ?? '');
  if (opts.showVal) parts.push(formatNumber(v, opts.formatCode ?? s.formatCode));
  if (opts.showPercent) parts.push(total ? formatNumber(v / total, '0%') : '');
  return parts.filter(Boolean).join(', ');
}

export function smoothPath(points: [number, number][]): string {
  if (points.length < 3) return points.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('');
  let d = `M${r2(points[0][0])} ${r2(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return d;
}

export function drawKey(svg: Svg, x: number, y: number, it: LegendItem) {
  if (it.line) {
    const st = it.stroke ?? { color: '#000', width: 2 };
    svg.line(x, y, x + 22, y, { ...st, width: Math.min(st.width, 3), dash: st.dash });
    if (it.marker) drawMarker(svg, x + 11, y, it.marker, st.color);
  } else svg.rect(x, y - 4, 22, 8, it.fill ?? '#999');
}

export function drawPie(svg: Svg, plot: Plot, theme: OfficeTheme, left: number, top: number, right: number, bottom: number) {
  const s = plot.series[0];
  if (!s) return;
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const r = Math.max(5, (Math.min(right - left, bottom - top) / 2) * 0.92);
  const hole = plot.type === 'doughnut' ? (r * plot.holeSize) / 100 : 0;
  const values = s.values.map((v) => (v !== null && v > 0 ? v : 0));
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return;
  let angle = (plot.firstSliceAng * Math.PI) / 180;
  const at = (a: number, rad: number): [number, number] => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  const labels: (() => void)[] = [];
  values.forEach((v, i) => {
    if (!v) return;
    const sweep = (v / total) * Math.PI * 2;
    const a0 = angle;
    const a1 = angle + sweep;
    angle = a1;
    const fill = seriesFill(s, plot, theme, i);
    const large = sweep > Math.PI ? 1 : 0;
    const edge: Stroke = { color: '#FFFFFF', width: 1 };
    if (sweep >= Math.PI * 2 - 1e-6) {
      svg.parts.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(r)}" fill="${esc(fill)}"/>`);
      if (hole) svg.parts.push(`<circle cx="${r2(cx)}" cy="${r2(cy)}" r="${r2(hole)}" fill="#FFFFFF"/>`);
    } else {
      const [x0, y0] = at(a0, r);
      const [x1, y1] = at(a1, r);
      let d = `M${r2(x0)} ${r2(y0)}A${r2(r)} ${r2(r)} 0 ${large} 1 ${r2(x1)} ${r2(y1)}`;
      if (hole) {
        const [x2, y2] = at(a1, hole);
        const [x3, y3] = at(a0, hole);
        d += `L${r2(x2)} ${r2(y2)}A${r2(hole)} ${r2(hole)} 0 ${large} 0 ${r2(x3)} ${r2(y3)}Z`;
      } else d += `L${r2(cx)} ${r2(cy)}Z`;
      svg.path(d, fill, edge);
    }
    const opts = s.labels;
    if (opts && (opts.showVal || opts.showPercent || opts.showCatName || opts.showSerName)) {
      const text = labelText(s, i, s.values[i]!, total, opts);
      const mid = (a0 + a1) / 2;
      const outside = opts.pos === 'outEnd';
      const [lx, ly] = at(mid, outside ? r + 12 : hole ? (r + hole) / 2 : r * 0.65);
      labels.push(() => svg.text(lx, ly, text, outside ? opts.style : { ...opts.style, color: opts.style.color === '#404040' ? '#FFFFFF' : opts.style.color }, outside ? (Math.sin(mid) >= 0 ? 'start' : 'end') : 'middle'));
    }
  });
  for (const l of labels) l();
}
