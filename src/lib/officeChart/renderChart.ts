// A ChartModel drawn as an SVG string: layout, axes, series, legend and data table.
import { t } from '../../i18n';
import { autoColor } from './theme';
import { formatNumber } from './numberFormat';
import { TEXT, type Axis, type ChartModel, type Plot, type TextStyle } from './model';
import { niceScale, ticksOf } from './scale';
import { lineHeight, r2, Svg, textWidth, wrap } from './svg';
import { drawKey, drawMarker, drawPie, labelText, type LegendItem, seriesFill, seriesStroke, smoothPath } from './series';

/** The chart as an SVG document, `width` x `height` px. */
export function renderChartSvg(model: ChartModel, width: number, height: number): string {
  const theme = model.theme;
  const W = Math.max(40, width);
  const H = Math.max(30, height);
  const svg = new Svg(model.font);
  svg.rect(0.5, 0.5, W - 1, H - 1, model.fill === 'none' ? 'none' : model.fill, model.border && model.border.color !== 'none' ? { ...model.border, color: model.border.color === 'auto' ? '#D9D9D9' : model.border.color } : model.border ? undefined : { color: '#D9D9D9', width: 1 });
  const pad = 9;
  let top = pad;
  let bottom = H - pad;
  let left = pad;
  let right = W - pad;

  if (model.title?.text) {
    const lines = wrap(model.title.text, model.title.style, W - 2 * pad);
    const lh = lineHeight(model.title.style);
    lines.forEach((l, i) => svg.text(W / 2, top + lh * (i + 0.5), l, model.title!.style));
    top += lines.length * lh + 8;
  }

  if (model.unsupported) {
    const style: TextStyle = { sizePt: 10, color: '#7F7F7F', bold: false, italic: false };
    svg.text(W / 2, (top + bottom) / 2, t("This chart can't be previewed."), style);
    return svg.done(W, H);
  }

  const pieLike = model.plots[0]?.type === 'pie' || model.plots[0]?.type === 'doughnut';
  const cartesian = model.plots.filter((p) => p.type !== 'pie' && p.type !== 'doughnut');

  // Legend entries: the series, or a pie's slices.
  const items: LegendItem[] = [];
  if (pieLike) {
    const plot = model.plots[0];
    const s = plot.series[0];
    s?.values.forEach((_, i) => {
      if (!model.legend?.hidden.has(i)) items.push({ label: s.categories[i] ?? String(i + 1), fill: seriesFill(s, plot, theme, i), line: false });
    });
  } else
    for (const plot of model.plots)
      for (const s of plot.series) {
        if (model.legend?.hidden.has(s.index)) continue;
        const line = plot.type === 'line' || plot.type === 'scatter';
        items.push({ label: s.name, fill: line ? undefined : seriesFill(s, plot, theme), stroke: line ? seriesStroke(s, theme) : undefined, marker: line ? s.marker : undefined, line });
      }

  const legend = model.legend;
  const keyW = 22;
  if (legend && items.length) {
    const st = legend.style;
    const lh = lineHeight(st) + 4;
    const itemW = (it: LegendItem) => keyW + 5 + textWidth(it.label, st) + 14;
    if (legend.pos === 'b' || legend.pos === 't') {
      const rows: LegendItem[][] = [[]];
      let rowW = 0;
      for (const it of items) {
        const w = itemW(it);
        if (rowW + w > right - left && rows[rows.length - 1].length) {
          rows.push([]);
          rowW = 0;
        }
        rows[rows.length - 1].push(it);
        rowW += w;
      }
      const h = rows.length * lh;
      const y0 = legend.pos === 'b' ? bottom - h : top;
      rows.forEach((row, ri) => {
        const total = row.reduce((a, it) => a + itemW(it), 0) - 14;
        let x = (W - total) / 2;
        for (const it of row) {
          drawKey(svg, x, y0 + lh * (ri + 0.5), it);
          svg.text(x + keyW + 5, y0 + lh * (ri + 0.5), it.label, st, 'start');
          x += itemW(it);
        }
      });
      if (legend.pos === 'b') bottom -= h + 6;
      else top += h + 6;
    } else {
      const colW = Math.min((right - left) * 0.4, Math.max(...items.map((it) => itemW(it) - 14)));
      const h = items.length * lh;
      const x0 = legend.pos === 'l' ? left : right - colW;
      const y0 = legend.pos === 'tr' ? top : Math.max(top, (top + bottom - h) / 2);
      items.forEach((it, i) => {
        drawKey(svg, x0, y0 + lh * (i + 0.5), it);
        svg.text(x0 + keyW + 5, y0 + lh * (i + 0.5), it.label, st, 'start');
      });
      if (legend.pos === 'l') left += colW + 10;
      else right -= colW + 10;
    }
  }

  if (pieLike) {
    drawPie(svg, model.plots[0], theme, left, top, right, bottom);
    return svg.done(W, H);
  }
  if (!cartesian.length) return svg.done(W, H);

  // Axes: a category axis, and one or two value axes (the second on the right).
  const axisOf = (id: string) => model.axes.get(id);
  const first = cartesian[0];
  const horizontal = first.horizontal;
  const scatter = first.type === 'scatter';
  const catAxis = axisOf(first.axIds[0]);
  const primaryVal = axisOf(first.axIds[1]);
  const valIds = [...new Set(cartesian.map((p) => p.axIds[1]))];
  const secondaryId = valIds.find((id) => id !== first.axIds[1]);
  const secondaryVal = secondaryId ? axisOf(secondaryId) : undefined;
  const nCats = Math.max(1, ...cartesian.flatMap((p) => p.series.map((s) => Math.max(s.values.length, s.categories.length))));
  const categories = Array.from({ length: nCats }, (_, i) => cartesian.flatMap((p) => p.series).find((s) => s.categories[i])?.categories[i] ?? String(i + 1));
  const valStyle = primaryVal?.labelStyle ?? { sizePt: 9, color: TEXT, bold: false, italic: false };
  const catStyle = catAxis?.labelStyle ?? valStyle;

  // Value ranges per value axis (stacked groups add up).
  const ranges = new Map<string, { lo: number; hi: number; percent: boolean }>();
  for (const p of cartesian) {
    const id = p.axIds[1];
    const r = ranges.get(id) ?? { lo: Infinity, hi: -Infinity, percent: false };
    if (p.grouping === 'stacked' || p.grouping === 'percentStacked') {
      for (let i = 0; i < nCats; i++) {
        let pos = 0;
        let neg = 0;
        const total = p.series.reduce((a, s) => a + Math.abs(s.values[i] ?? 0), 0) || 1;
        for (const s of p.series) {
          const v = (s.values[i] ?? 0) / (p.grouping === 'percentStacked' ? total : 1);
          if (v >= 0) pos += v;
          else neg += v;
        }
        r.lo = Math.min(r.lo, neg);
        r.hi = Math.max(r.hi, pos);
      }
      r.percent ||= p.grouping === 'percentStacked';
    } else
      for (const s of p.series)
        for (const v of s.values)
          if (v !== null) {
            r.lo = Math.min(r.lo, v);
            r.hi = Math.max(r.hi, v);
          }
    if (p.type === 'bar' || p.type === 'area') {
      r.lo = Math.min(r.lo, 0);
      r.hi = Math.max(r.hi, 0);
    }
    ranges.set(id, r);
  }

  // Vertical space: axis titles, category labels or the data table.
  const catTitleH = catAxis?.title?.text && !catAxis.deleted ? lineHeight(catAxis.title.style) + 6 : 0;
  const valTitleW = primaryVal?.title?.text && !primaryVal.deleted ? lineHeight(primaryVal.title.style) + 6 : 0;
  const secTitleW = secondaryVal?.title?.text && !secondaryVal.deleted ? lineHeight(secondaryVal.title.style) + 6 : 0;
  const table = !horizontal && !scatter ? model.dataTable : undefined;
  const tableSeries = table ? cartesian.flatMap((p) => p.series.map((s) => ({ s, p }))) : [];
  const rowH = table ? lineHeight(table.style) + 7 : 0;
  const tableKeyW = table ? Math.max(...tableSeries.map(({ s }) => textWidth(s.name, table.style))) + (table.keys ? keyW + 14 : 10) : 0;
  const catShown = !!catAxis && !catAxis.deleted && catAxis.labelsShown;
  const valShown = !!primaryVal && !primaryVal.deleted && primaryVal.labelsShown;

  // Horizontal value axis (bars) or a category axis along the bottom.
  const bottomLabelH = table ? rowH * (tableSeries.length + 1) : horizontal ? (valShown ? lineHeight(valStyle) + 4 : 0) : catShown ? lineHeight(catStyle) + 4 : 0;
  const plotTop = top + 4;
  let plotBottom = bottom - catTitleH - bottomLabelH;
  const plotH0 = Math.max(10, plotBottom - plotTop);

  const tickCount = (len: number, style: TextStyle) => Math.max(2, Math.min(10, Math.floor(len / (lineHeight(style) * 2.4))));
  const scaleFor = (id: string | undefined, length: number) => {
    const axis = id ? axisOf(id) : undefined;
    const r = id ? ranges.get(id) : undefined;
    if (!r || !Number.isFinite(r.lo)) return niceScale(0, 1, 5);
    if (r.percent) return niceScale(Math.min(0, r.lo), Math.max(0, r.hi), tickCount(length, valStyle), { min: axis?.min ?? (r.lo < 0 ? undefined : 0), max: axis?.max ?? (r.hi > 0 ? 1 : undefined), unit: axis?.majorUnit }, false);
    return niceScale(r.lo, r.hi, tickCount(length, valStyle), { min: axis?.min, max: axis?.max, unit: axis?.majorUnit });
  };
  const valFormat = (axis: Axis | undefined, p?: Plot) => {
    if (p?.grouping === 'percentStacked') return '0%';
    if (axis?.formatCode && !(axis.sourceLinked && /general/i.test(axis.formatCode))) return axis.formatCode;
    return p?.series[0]?.formatCode ?? 'General';
  };
  const primaryPlot = cartesian.find((p) => p.axIds[1] === first.axIds[1]);
  const secondaryPlot = cartesian.find((p) => p.axIds[1] === secondaryId);

  // Scatter: the x axis is a value axis too.
  let xScale: { min: number; max: number; step: number } | undefined;
  if (scatter) {
    const xs = cartesian.flatMap((p) => p.series.flatMap((s) => (s.xValues ?? []).filter((v): v is number => v !== null)));
    xScale = niceScale(Math.min(...xs), Math.max(...xs), tickCount(right - left, catStyle), { min: catAxis?.min, max: catAxis?.max, unit: catAxis?.majorUnit });
  }

  let plotLeft: number;
  let plotRight: number;
  let primary: { min: number; max: number; step: number };
  let secondary: { min: number; max: number; step: number } | undefined;
  if (!horizontal) {
    primary = scaleFor(first.axIds[1], plotH0);
    secondary = secondaryId ? scaleFor(secondaryId, plotH0) : undefined;
    const fmtP = valFormat(primaryVal, primaryPlot);
    const labelW = valShown ? Math.max(...ticksOf(primary).map((t) => textWidth(formatNumber(t, fmtP), valStyle))) + 7 : 0;
    const secShown = secondaryVal && !secondaryVal.deleted && secondaryVal.labelsShown;
    const secW = secondary && secShown ? Math.max(...ticksOf(secondary).map((t) => textWidth(formatNumber(t, valFormat(secondaryVal, secondaryPlot)), secondaryVal!.labelStyle))) + 7 : 0;
    plotLeft = left + Math.max(valTitleW + labelW, tableKeyW);
    plotRight = right - Math.max(secW + secTitleW, 6);
  } else {
    const catLabelW = catShown ? Math.min((right - left) * 0.4, Math.max(...categories.map((c) => textWidth(c, catStyle)))) + 7 : 0;
    plotLeft = left + valTitleW + catLabelW;
    plotRight = right - 8;
    primary = scaleFor(first.axIds[1], plotRight - plotLeft);
    secondary = secondaryId ? scaleFor(secondaryId, plotRight - plotLeft) : undefined;
  }
  const plotW = Math.max(10, plotRight - plotLeft);

  // Category labels that do not fit side by side are turned 45 degrees (and the plot made shorter for them).
  const band = (horizontal ? plotH0 : plotW) / nCats;
  let rotateCats = false;
  if (!horizontal && !scatter && catShown && !table) {
    const widest = Math.max(...categories.map((c) => textWidth(c, catStyle)));
    if (widest > band * 0.95) {
      rotateCats = true;
      const extra = Math.min(widest * 0.71, (bottom - top) * 0.35) - lineHeight(catStyle) * 0.3;
      plotBottom -= Math.max(0, extra);
      primary = scaleFor(first.axIds[1], plotBottom - plotTop);
      secondary = secondaryId ? scaleFor(secondaryId, plotBottom - plotTop) : undefined;
    }
  }
  const plotH = Math.max(10, plotBottom - plotTop);

  if (model.plotFill) svg.rect(plotLeft, plotTop, plotW, plotH, model.plotFill);

  // value -> pixel along the value axis; category index -> band start along the category axis
  const valPos = (v: number, s: { min: number; max: number }, reversed = false) => {
    const f = (v - s.min) / (s.max - s.min || 1);
    const g = reversed ? 1 - f : f;
    return horizontal ? plotLeft + g * plotW : plotBottom - g * plotH;
  };
  const catReversed = catAxis?.reversed ?? false;
  const bandLen = (horizontal ? plotH : plotW) / nCats;
  const bandStart = (i: number) => {
    const k = catReversed !== horizontal ? nCats - 1 - i : i; // bars: first category at the bottom, as Excel draws it
    return (horizontal ? plotTop : plotLeft) + k * bandLen;
  };
  const midCat = cartesian.every((p) => p.type !== 'bar') && catAxis && axisOf(first.axIds[1])?.crossBetween === 'midCat';
  const catCenter = (i: number) => (midCat && nCats > 1 ? (horizontal ? plotTop : plotLeft) + ((catReversed ? nCats - 1 - i : i) * (horizontal ? plotH : plotW)) / (nCats - 1) : bandStart(i) + bandLen / 2);
  const xPos = (x: number) => plotLeft + ((x - xScale!.min) / (xScale!.max - xScale!.min || 1)) * plotW;

  // Gridlines and value labels.
  const scaleOf = (p: Plot) => (p.axIds[1] === secondaryId && secondary ? secondary : primary);
  const reversedOf = (p: Plot) => axisOf(p.axIds[1])?.reversed ?? false;
  if (primaryVal?.gridlines)
    for (const t of ticksOf(primary)) {
      const pos = valPos(t, primary, primaryVal.reversed);
      if (horizontal) svg.line(pos, plotTop, pos, plotBottom, primaryVal.gridlines);
      else svg.line(plotLeft, pos, plotRight, pos, primaryVal.gridlines);
    }
  if (scatter && catAxis?.gridlines && xScale) for (const t of ticksOf(xScale)) svg.line(xPos(t), plotTop, xPos(t), plotBottom, catAxis.gridlines);
  if (valShown) {
    const fmt = valFormat(primaryVal, primaryPlot);
    for (const t of ticksOf(primary)) {
      const pos = valPos(t, primary, primaryVal!.reversed);
      if (horizontal) svg.text(pos, plotBottom + 4 + lineHeight(valStyle) / 2, formatNumber(t, fmt), valStyle);
      else svg.text(plotLeft - 5, pos, formatNumber(t, fmt), valStyle, 'end');
    }
  }
  if (secondary && secondaryVal && !secondaryVal.deleted && secondaryVal.labelsShown && !horizontal) {
    const fmt = valFormat(secondaryVal, secondaryPlot);
    for (const t of ticksOf(secondary)) svg.text(plotRight + 5, valPos(t, secondary, secondaryVal.reversed), formatNumber(t, fmt), secondaryVal.labelStyle, 'start');
  }
  if (primaryVal?.line && !primaryVal.deleted) {
    if (horizontal) svg.line(plotLeft, plotBottom, plotRight, plotBottom, primaryVal.line);
    else svg.line(plotLeft, plotTop, plotLeft, plotBottom, primaryVal.line);
  }

  // Axis titles.
  if (valTitleW && primaryVal?.title) {
    if (horizontal) svg.text((plotLeft + plotRight) / 2, bottom - catTitleH / 2, primaryVal.title.text, primaryVal.title.style);
    else svg.text(left + valTitleW / 2, (plotTop + plotBottom) / 2, primaryVal.title.text, primaryVal.title.style, 'middle', -90);
  }
  if (secTitleW && secondaryVal?.title) svg.text(right - secTitleW / 2, (plotTop + plotBottom) / 2, secondaryVal.title.text, secondaryVal.title.style, 'middle', 90);
  if (catTitleH && catAxis?.title) {
    if (horizontal) svg.text(left + lineHeight(catAxis.title.style) / 2 + 2, (plotTop + plotBottom) / 2, catAxis.title.text, catAxis.title.style, 'middle', -90);
    else svg.text((plotLeft + plotRight) / 2, bottom - catTitleH / 2 + 2, catAxis.title.text, catAxis.title.style);
  }

  // Series, with data labels drawn last so bars do not cover them.
  const labels: (() => void)[] = [];
  for (const plot of cartesian) {
    const sc = scaleOf(plot);
    const rev = reversedOf(plot);
    const stacked = plot.grouping === 'stacked' || plot.grouping === 'percentStacked';
    const totals = Array.from({ length: nCats }, (_, i) => plot.series.reduce((a, s) => a + Math.abs(s.values[i] ?? 0), 0) || 1);
    const norm = (v: number, i: number) => (plot.grouping === 'percentStacked' ? v / totals[i] : v);

    if (plot.type === 'bar') {
      const n = stacked ? 1 : plot.series.length;
      const ov = stacked ? 1 : plot.overlap / 100;
      const gap = plot.gapWidth / 100;
      const barW = bandLen / (n - (n - 1) * ov + gap);
      const pos = new Array(nCats).fill(0);
      const neg = new Array(nCats).fill(0);
      plot.series.forEach((s, si) => {
        for (let i = 0; i < nCats; i++) {
          const raw = s.values[i];
          if (raw === null || raw === undefined) continue;
          const v = norm(raw, i);
          let from = 0;
          let to = v;
          if (stacked) {
            from = v >= 0 ? pos[i] : neg[i];
            to = from + v;
            if (v >= 0) pos[i] = to;
            else neg[i] = to;
          }
          const a = valPos(from, sc, rev);
          const b = valPos(to, sc, rev);
          const k = stacked ? 0 : si;
          const offset = bandStart(i) + (gap * barW) / 2 + k * barW * (1 - ov);
          const fill = seriesFill(s, plot, theme, plot.varyColors && plot.series.length === 1 ? i : undefined);
          const outline = s.stroke && s.stroke.color !== 'none' && s.stroke.color !== 'auto' ? s.stroke : undefined;
          if (horizontal) svg.rect(Math.min(a, b), offset, Math.abs(b - a), barW, fill, outline);
          else svg.rect(offset, Math.min(a, b), barW, Math.abs(b - a), fill, outline);
          const opts = s.labels;
          if (opts && (opts.showVal || opts.showCatName || opts.showSerName || opts.showPercent)) {
            const text = labelText(s, i, raw, totals[i], opts);
            const where = opts.pos ?? (stacked ? 'ctr' : 'outEnd');
            const up = v >= 0 !== rev;
            labels.push(() => {
              const st = opts.style;
              const mid = offset + barW / 2;
              const lh = lineHeight(st);
              if (horizontal) {
                const x = where === 'ctr' ? (a + b) / 2 : where === 'inEnd' ? b - (up ? 4 : -4) : where === 'inBase' ? a + (up ? 4 : -4) : b + (up ? 4 : -4);
                svg.text(x, mid, text, st, where === 'ctr' ? 'middle' : (where === 'outEnd') === up ? 'start' : 'end');
              } else {
                const y = where === 'ctr' ? (a + b) / 2 : where === 'inEnd' ? b + (up ? lh / 2 + 2 : -lh / 2 - 2) : where === 'inBase' ? a - (up ? lh / 2 + 2 : -lh / 2 - 2) : b - (up ? lh / 2 + 1 : -lh / 2 - 1);
                svg.text(mid, y, text, st);
              }
            });
          }
        }
      });
    } else if (plot.type === 'line' || plot.type === 'area' || plot.type === 'scatter') {
      const acc = new Array(nCats).fill(0);
      plot.series.forEach((s) => {
        const pts: ([number, number] | null)[] = [];
        const baseline: [number, number][] = [];
        const n = plot.type === 'scatter' ? s.values.length : nCats;
        for (let i = 0; i < n; i++) {
          const raw = s.values[i];
          const x = plot.type === 'scatter' ? (s.xValues?.[i] !== null && s.xValues?.[i] !== undefined ? xPos(s.xValues[i]!) : NaN) : catCenter(i);
          if (raw === null || raw === undefined || Number.isNaN(x)) {
            pts.push(null);
            continue;
          }
          let v = norm(raw, i);
          const from = stacked ? acc[i] : 0;
          if (stacked) {
            v = from + v;
            acc[i] = v;
          }
          const y = valPos(v, sc, rev);
          pts.push(horizontal ? [y, x] : [x, y]);
          baseline.push(horizontal ? [valPos(from, sc, rev), x] : [x, valPos(from, sc, rev)]);
        }
        const color = plot.type === 'area' ? seriesFill(s, plot, theme) : seriesStroke(s, theme).color;
        if (plot.type === 'area') {
          const run = pts.filter((p): p is [number, number] => !!p);
          if (run.length) {
            const d = run.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join('') + [...baseline].reverse().map(([x, y]) => `L${r2(x)} ${r2(y)}`).join('') + 'Z';
            svg.path(d, color, s.stroke && s.stroke.color !== 'auto' ? s.stroke : undefined);
          }
        } else {
          const stroke = seriesStroke(s, theme);
          // Gaps (empty cells) break the line.
          const runs: [number, number][][] = [[]];
          for (const p of pts) {
            if (p) runs[runs.length - 1].push(p);
            else if (runs[runs.length - 1].length) runs.push([]);
          }
          for (const run of runs) if (run.length > 1 && stroke.color !== 'none') svg.path(s.smooth ? smoothPath(run) : run.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(y)}`).join(''), 'none', { ...stroke }, ' stroke-linecap="round"');
          if (s.marker) for (const p of pts) if (p) drawMarker(svg, p[0], p[1], s.marker, stroke.color === 'none' ? autoColor(s.index, theme) : stroke.color);
        }
        const opts = s.labels;
        if (opts && (opts.showVal || opts.showCatName || opts.showSerName || opts.showPercent))
          pts.forEach((p, i) => {
            if (!p) return;
            const text = labelText(s, i, s.values[i]!, totals[i] ?? 0, opts);
            const where = opts.pos ?? (plot.type === 'area' ? 'ctr' : 'r');
            labels.push(() => {
              const st = opts.style;
              const lh = lineHeight(st);
              if (where === 't') svg.text(p[0], p[1] - lh * 0.7, text, st);
              else if (where === 'b') svg.text(p[0], p[1] + lh * 0.7, text, st);
              else if (where === 'l') svg.text(p[0] - 6, p[1], text, st, 'end');
              else if (where === 'ctr') svg.text(p[0], p[1], text, st);
              else svg.text(p[0] + 6, p[1], text, st, 'start');
            });
          });
      });
    }
  }

  // The category axis line (at zero when it is in range), then its labels, the data table, or scatter's x labels.
  if (catAxis && !catAxis.deleted && catAxis.line && !scatter) {
    const at = valPos(Math.min(Math.max(0, primary.min), primary.max), primary, primaryVal?.reversed);
    if (horizontal) svg.line(at, plotTop, at, plotBottom, catAxis.line);
    else svg.line(plotLeft, at, plotRight, at, catAxis.line);
  }
  if (scatter && xScale && catShown) {
    if (catAxis?.line) svg.line(plotLeft, plotBottom, plotRight, plotBottom, catAxis.line);
    const fmt = catAxis?.formatCode && !(catAxis.sourceLinked && /general/i.test(catAxis.formatCode)) ? catAxis.formatCode : 'General';
    for (const t of ticksOf(xScale)) svg.text(xPos(t), plotBottom + 4 + lineHeight(catStyle) / 2, formatNumber(t, fmt), catStyle);
  } else if (table) {
    const st = table.style;
    const stroke = { ...table.stroke, color: table.stroke.color === 'auto' ? '#D9D9D9' : table.stroke.color };
    const tableTop = plotBottom;
    const tableLeft = plotLeft - tableKeyW;
    categories.forEach((c, i) => svg.text(bandStart(i) + bandLen / 2, tableTop + rowH / 2, c, st));
    tableSeries.forEach(({ s, p }, r) => {
      const y = tableTop + rowH * (r + 1);
      if (table.keys) drawKey(svg, tableLeft + 5, y + rowH / 2, { label: s.name, line: p.type === 'line', fill: p.type === 'line' ? undefined : seriesFill(s, p, theme), stroke: p.type === 'line' ? seriesStroke(s, theme) : undefined, marker: p.type === 'line' ? s.marker : undefined });
      svg.text(tableLeft + (table.keys ? keyW + 9 : 5), y + rowH / 2, s.name, st, 'start');
      s.values.forEach((v, i) => {
        if (v !== null) svg.text(bandStart(i) + bandLen / 2, y + rowH / 2, formatNumber(v, s.formatCode), st);
      });
      if (table.horz && r > 0) svg.line(tableLeft, y, plotRight, y, stroke);
    });
    const tableBottom = tableTop + rowH * (tableSeries.length + 1);
    if (table.vert)
      for (let i = 0; i <= nCats; i++) {
        const x = plotLeft + i * bandLen;
        svg.line(x, i === 0 || i === nCats ? tableTop + (i === 0 ? rowH : 0) : tableTop, x, tableBottom, stroke);
      }
    if (table.outline) {
      svg.line(tableLeft, tableTop + rowH, plotLeft, tableTop + rowH, stroke);
      svg.line(tableLeft, tableTop + rowH, tableLeft, tableBottom, stroke);
      svg.line(tableLeft, tableBottom, plotRight, tableBottom, stroke);
      svg.line(plotRight, tableTop, plotRight, tableBottom, stroke);
      svg.line(plotLeft, tableTop + rowH, plotLeft, tableBottom, stroke);
      svg.line(plotLeft, tableTop + rowH, plotRight, tableTop + rowH, stroke);
    }
  } else if (catShown) {
    if (horizontal) categories.forEach((c, i) => svg.text(plotLeft - 5, catCenter(i), c, catStyle, 'end'));
    else if (rotateCats) categories.forEach((c, i) => svg.text(catCenter(i) + 3, plotBottom + 6, c, catStyle, 'end', -45));
    else categories.forEach((c, i) => svg.text(catCenter(i), plotBottom + 4 + lineHeight(catStyle) / 2, c, catStyle));
  }

  for (const draw of labels) draw();
  return svg.done(W, H);
}
