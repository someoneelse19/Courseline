// A chart part (DrawingML XML) read into a ChartModel.
import { kid, kids, num, on, parseXml, path, val } from './xml';
import { DEFAULT_THEME, fillOf, type OfficeTheme, type Stroke, strokeOf } from './theme';
import { formatNumber } from './numberFormat';
import { TEXT, type Axis, type ChartModel, type DataLabels, type Label, type Plot, type PlotType, type TextStyle } from './model';

const LIGHT_LINE: Stroke = { color: '#D9D9D9', width: 1 };

function textStyle(txPr: Element | undefined, theme: OfficeTheme, base: TextStyle): TextStyle {
  const p = path(txPr, 'p') ?? kid(txPr, 'p');
  const def = path(p, 'pPr', 'defRPr');
  return runStyle(def, theme, base);
}
function runStyle(rPr: Element | undefined, theme: OfficeTheme, base: TextStyle): TextStyle {
  if (!rPr) return base;
  const sz = num(rPr.getAttribute('sz'));
  const b = rPr.getAttribute('b');
  const i = rPr.getAttribute('i');
  const color = fillOf(rPr, theme);
  return {
    sizePt: sz ? sz / 100 : base.sizePt,
    bold: b === null ? base.bold : b === '1' || b === 'true',
    italic: i === null ? base.italic : i === '1' || i === 'true',
    color: color && color !== 'none' ? color : base.color,
  };
}

/** The text of a <c:tx> (rich text or a cell reference's cached value), with its style. */
function readTx(tx: Element | undefined, txPr: Element | undefined, theme: OfficeTheme, base: TextStyle): Label | undefined {
  if (!tx) return undefined;
  const rich = kid(tx, 'rich');
  if (rich) {
    const paras = kids(rich, 'p');
    const firstRun = paras.flatMap((p) => kids(p, 'r'))[0];
    let style = runStyle(path(paras[0], 'pPr', 'defRPr'), theme, textStyle(txPr, theme, base));
    style = runStyle(kid(firstRun, 'rPr'), theme, style);
    const text = paras.map((p) => kids(p, 'r').concat(kids(p, 'fld')).map((r) => kid(r, 't')?.textContent ?? '').join('')).join('\n');
    return { text, style };
  }
  const ref = kid(tx, 'strRef');
  const cached = ref ? stringsOf(kid(ref, 'strCache')).join(' ') : (kid(tx, 'v')?.textContent ?? '');
  return { text: cached, style: textStyle(txPr, theme, base) };
}

function stringsOf(cache: Element | undefined): string[] {
  if (!cache) return [];
  const count = num(val(cache, 'ptCount')) ?? 0;
  const out: string[] = new Array(count).fill('');
  for (const pt of kids(cache, 'pt')) {
    const i = num(pt.getAttribute('idx')) ?? 0;
    if (i < 10000) out[i] = kid(pt, 'v')?.textContent ?? '';
  }
  return out;
}
function numbersOf(cache: Element | undefined): { values: (number | null)[]; formatCode: string } {
  if (!cache) return { values: [], formatCode: 'General' };
  const count = num(val(cache, 'ptCount')) ?? 0;
  const values: (number | null)[] = new Array(Math.min(count, 10000)).fill(null);
  for (const pt of kids(cache, 'pt')) {
    const i = num(pt.getAttribute('idx')) ?? 0;
    const v = num(kid(pt, 'v')?.textContent);
    if (i < 10000 && v !== undefined) values[i] = v;
  }
  return { values, formatCode: kid(cache, 'formatCode')?.textContent || 'General' };
}

/** Category labels from <c:cat> (or <c:xVal>): text, numbers or a multi-level reference (its innermost level). */
function categoriesOf(cat: Element | undefined): { labels: string[]; numbers?: (number | null)[] } {
  if (!cat) return { labels: [] };
  const strCache = path(cat, 'strRef', 'strCache') ?? kid(cat, 'strLit');
  if (strCache) return { labels: stringsOf(strCache) };
  const multi = path(cat, 'multiLvlStrRef', 'multiLvlStrCache');
  if (multi) {
    const count = num(val(multi, 'ptCount')) ?? 0;
    const lvl = kid(multi, 'lvl');
    const out: string[] = new Array(count).fill('');
    for (const pt of kids(lvl, 'pt')) out[num(pt.getAttribute('idx')) ?? 0] = kid(pt, 'v')?.textContent ?? '';
    return { labels: out };
  }
  const numCache = path(cat, 'numRef', 'numCache') ?? kid(cat, 'numLit');
  if (numCache) {
    const { values, formatCode } = numbersOf(numCache);
    return { labels: values.map((v) => (v === null ? '' : formatNumber(v, formatCode))), numbers: values };
  }
  return { labels: [] };
}

const PLOT_KINDS: Record<string, { type: PlotType; horizontal?: boolean }> = {
  barChart: { type: 'bar' }, bar3DChart: { type: 'bar' }, lineChart: { type: 'line' }, line3DChart: { type: 'line' },
  areaChart: { type: 'area' }, area3DChart: { type: 'area' }, pieChart: { type: 'pie' }, pie3DChart: { type: 'pie' },
  doughnutChart: { type: 'doughnut' }, scatterChart: { type: 'scatter' },
};
const UNSUPPORTED_KINDS: Record<string, string> = {
  radarChart: 'radar', bubbleChart: 'bubble', stockChart: 'stock', surfaceChart: 'surface', surface3DChart: 'surface', ofPieChart: 'pie of pie',
};

function readLabels(dLbls: Element | undefined, theme: OfficeTheme, base: TextStyle, inherited?: DataLabels): DataLabels | undefined {
  if (!dLbls) return inherited;
  if (on(dLbls, 'delete')) return undefined;
  const numFmt = kid(dLbls, 'numFmt');
  return {
    showVal: kid(dLbls, 'showVal') ? on(dLbls, 'showVal') : (inherited?.showVal ?? false),
    showPercent: kid(dLbls, 'showPercent') ? on(dLbls, 'showPercent') : (inherited?.showPercent ?? false),
    showCatName: kid(dLbls, 'showCatName') ? on(dLbls, 'showCatName') : (inherited?.showCatName ?? false),
    showSerName: kid(dLbls, 'showSerName') ? on(dLbls, 'showSerName') : (inherited?.showSerName ?? false),
    pos: val(dLbls, 'dLblPos') ?? inherited?.pos,
    style: textStyle(kid(dLbls, 'txPr'), theme, inherited?.style ?? base),
    formatCode: numFmt && numFmt.getAttribute('sourceLinked') !== '1' ? (numFmt.getAttribute('formatCode') ?? undefined) : inherited?.formatCode,
  };
}

/** A chart part (the XML of chartN.xml) as a model, with colors resolved against the document's theme. */
export function parseChart(xml: string, theme: OfficeTheme = DEFAULT_THEME): ChartModel {
  const doc = parseXml(xml);
  const space = doc.documentElement;
  const chart = kid(space, 'chart');
  const font = theme.minorFont;
  // Office's defaults are 9pt text, 10pt axis titles and a 14pt chart title; a chart-wide size (PowerPoint's are
  // 18pt) scales the titles with it.
  const baseText = textStyle(kid(space, 'txPr'), theme, { sizePt: 9, color: TEXT, bold: false, italic: false });
  const spaceFill = fillOf(kid(space, 'spPr'), theme);
  const model: ChartModel = {
    plots: [],
    axes: new Map(),
    fill: spaceFill ?? '#FFFFFF',
    border: strokeOf(kid(space, 'spPr'), theme),
    font,
    theme,
  };
  if (!chart) {
    model.unsupported = 'chart';
    return model;
  }
  const plotArea = kid(chart, 'plotArea');
  const pf = fillOf(kid(plotArea, 'spPr'), theme);
  model.plotFill = pf && pf !== 'none' ? pf : undefined;

  for (const el of plotArea?.children ?? []) {
    const name = el.localName;
    if (UNSUPPORTED_KINDS[name]) {
      model.unsupported ??= UNSUPPORTED_KINDS[name];
      continue;
    }
    const kind = PLOT_KINDS[name];
    if (!kind) continue;
    const groupLabels = readLabels(kid(el, 'dLbls'), theme, { ...baseText, color: '#404040' });
    const grouping = (val(el, 'grouping') ?? (kind.type === 'bar' ? 'clustered' : 'standard')) as Plot['grouping'];
    const plot: Plot = {
      type: kind.type,
      horizontal: kind.type === 'bar' && val(el, 'barDir') === 'bar',
      grouping,
      gapWidth: num(val(el, 'gapWidth')) ?? 150,
      overlap: num(val(el, 'overlap')) ?? (grouping === 'stacked' || grouping === 'percentStacked' ? 100 : 0),
      varyColors: on(el, 'varyColors', kind.type === 'pie' || kind.type === 'doughnut'),
      holeSize: num(val(el, 'holeSize')) ?? 50,
      firstSliceAng: num(val(el, 'firstSliceAng')) ?? 0,
      markers: name === 'lineChart' ? on(el, 'marker', false) : kind.type === 'scatter',
      axIds: kids(el, 'axId').map((a) => a.getAttribute('val') ?? ''),
      series: [],
    };
    const scatterStyle = val(el, 'scatterStyle') ?? 'marker';
    for (const ser of kids(el, 'ser')) {
      const index = num(val(ser, 'idx')) ?? plot.series.length;
      const spPr = kid(ser, 'spPr');
      const values = numbersOf(path(ser, 'val', 'numRef', 'numCache') ?? path(ser, 'val', 'numLit') ?? path(ser, 'yVal', 'numRef', 'numCache') ?? path(ser, 'yVal', 'numLit'));
      const cats = categoriesOf(kid(ser, 'cat') ?? kid(ser, 'xVal'));
      const markerEl = kid(ser, 'marker');
      const symbol = val(markerEl, 'symbol') ?? (plot.markers ? 'auto' : 'none');
      const lineLike = kind.type === 'line' || kind.type === 'scatter';
      let stroke = strokeOf(spPr, theme);
      if (lineLike && kind.type === 'scatter' && !kid(spPr, 'ln') && (scatterStyle === 'marker' || scatterStyle === 'none')) stroke = { color: 'none', width: 0 };
      const pointFills = new Map<number, string>();
      for (const dPt of kids(ser, 'dPt')) {
        const f = fillOf(kid(dPt, 'spPr'), theme);
        if (f) pointFills.set(num(val(dPt, 'idx')) ?? 0, f);
      }
      plot.series.push({
        index,
        name: readTx(kid(ser, 'tx'), undefined, theme, baseText)?.text ?? `Series${index + 1}`,
        categories: cats.labels,
        values: values.values,
        xValues: kind.type === 'scatter' ? (cats.numbers ?? cats.labels.map((_, i) => i + 1)) : undefined,
        formatCode: values.formatCode,
        fill: fillOf(spPr, theme),
        stroke,
        marker:
          symbol === 'none'
            ? null
            : {
                symbol,
                size: num(val(markerEl, 'size')) ?? 5,
                fill: fillOf(kid(markerEl, 'spPr'), theme),
                stroke: strokeOf(kid(markerEl, 'spPr'), theme)?.color,
              },
        smooth: on(ser, 'smooth', false),
        labels: readLabels(kid(ser, 'dLbls'), theme, groupLabels?.style ?? { ...baseText, color: '#404040' }, groupLabels),
        pointFills,
      });
    }
    model.plots.push(plot);
  }
  if (!model.plots.length && !model.unsupported) {
    const other = [...(plotArea?.children ?? [])].find((c) => c.localName.endsWith('Chart'));
    model.unsupported = other ? other.localName.replace(/Chart$/, '') : 'empty';
  }

  for (const el of plotArea?.children ?? []) {
    const kind = { catAx: 'cat', valAx: 'val', dateAx: 'date', serAx: 'ser' }[el.localName] as Axis['kind'] | undefined;
    if (!kind) continue;
    const scaling = kid(el, 'scaling');
    const numFmt = kid(el, 'numFmt');
    const id = val(el, 'axId') ?? '';
    model.axes.set(id, {
      id,
      kind,
      pos: val(el, 'axPos') ?? (kind === 'val' ? 'l' : 'b'),
      deleted: on(el, 'delete'),
      title: kid(el, 'title') ? readTx(path(el, 'title', 'tx'), path(el, 'title', 'txPr'), theme, { ...baseText, sizePt: (baseText.sizePt * 10) / 9 }) : undefined,
      min: num(val(scaling, 'min')),
      max: num(val(scaling, 'max')),
      majorUnit: num(val(el, 'majorUnit')),
      reversed: val(scaling, 'orientation') === 'maxMin',
      gridlines: kid(el, 'majorGridlines') ? (strokeOf(path(el, 'majorGridlines', 'spPr'), theme) ?? LIGHT_LINE) : undefined,
      line: strokeOf(kid(el, 'spPr'), theme) ?? (kind === 'val' ? undefined : LIGHT_LINE),
      labelStyle: textStyle(kid(el, 'txPr'), theme, baseText),
      labelsShown: val(el, 'tickLblPos') !== 'none',
      formatCode: numFmt?.getAttribute('formatCode') ?? undefined,
      sourceLinked: numFmt?.getAttribute('sourceLinked') === '1',
      crossBetween: val(el, 'crossBetween') === 'midCat' ? 'midCat' : 'between',
    });
  }

  // Title: the file's text, or Excel's automatic one (the series name) when the chart has a single series.
  const titleEl = kid(chart, 'title');
  const allSeries = model.plots.flatMap((p) => p.series);
  if (titleEl) {
    const titleBase: TextStyle = { ...baseText, sizePt: (baseText.sizePt * 14) / 9 };
    model.title = readTx(kid(titleEl, 'tx'), kid(titleEl, 'txPr'), theme, titleBase) ?? (allSeries.length === 1 ? { text: allSeries[0].name, style: textStyle(kid(titleEl, 'txPr'), theme, titleBase) } : { text: 'Chart Title', style: textStyle(kid(titleEl, 'txPr'), theme, titleBase) });
  } else if (!on(chart, 'autoTitleDeleted') && allSeries.length === 1 && allSeries[0].name) {
    model.title = { text: allSeries[0].name, style: { ...baseText, sizePt: (baseText.sizePt * 14) / 9 } };
  }

  const legend = kid(chart, 'legend');
  if (legend)
    model.legend = {
      pos: val(legend, 'legendPos') ?? 'r',
      style: textStyle(kid(legend, 'txPr'), theme, baseText),
      hidden: new Set(kids(legend, 'legendEntry').filter((e) => on(e, 'delete')).map((e) => num(val(e, 'idx')) ?? -1)),
    };
  const table = kid(plotArea, 'dTable');
  if (table)
    model.dataTable = {
      horz: on(table, 'showHorzBorder'),
      vert: on(table, 'showVertBorder'),
      outline: on(table, 'showOutline'),
      keys: on(table, 'showKeys'),
      stroke: strokeOf(kid(table, 'spPr'), theme) ?? LIGHT_LINE,
      style: textStyle(kid(table, 'txPr'), theme, baseText),
    };
  return model;
}
