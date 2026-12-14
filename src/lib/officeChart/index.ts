// Office charts (DrawingML chart parts: xl/charts/chartN.xml, word/charts/chartN.xml, ppt/charts/chartN.xml), read into a
// small model and drawn as an SVG string. Excel, Word and PowerPoint all store charts this way, with the numbers and
// labels cached in the part itself, so no formulas are needed. The SVG is shown through <img> (a data: URL, or a picture
// put into a .docx), where nothing in it can run, and every piece of text from the file is escaped.
//
// Drawn: column and bar (clustered, stacked, 100%), line, area, pie, doughnut and scatter, their 3-D variants flat,
// combinations of them, secondary value axes, titles, axis titles, gridlines, data labels, legends and data tables, in
// the file's colors (theme colors with their modifiers). Other kinds (radar, bubble, stock, surface, the 2016 "chartex"
// kinds) get a framed note instead ("This chart can't be previewed.", translated). The layout is Excel's automatic one;
// a manual layout dragged by hand is not followed. Text sizes follow the chart's own (PowerPoint charts are 18pt).
//
// Used by the spreadsheet view (lib/xlsxStyles.ts, components/FileViewer/), Word (lib/docxCharts.ts) and
// PowerPoint (lib/pptxCharts.ts).

export type { ChartModel } from './model';
export { formatNumber } from './numberFormat';
export { parseChart } from './parseChart';
export { renderChartSvg } from './renderChart';
export { niceScale } from './scale';
export { svgDataUrl, textWidth } from './svg';
export { autoColor, DEFAULT_THEME, drawingColor, fillOf, readOfficeTheme, strokeOf, type OfficeTheme, type Stroke } from './theme';
