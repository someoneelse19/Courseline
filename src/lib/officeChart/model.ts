// A chart as data: what parseChart reads and renderChartSvg draws.
import type { OfficeTheme, Stroke } from './theme';

export interface TextStyle {
  sizePt: number;
  color: string;
  bold: boolean;
  italic: boolean;
}
export interface Label {
  text: string;
  style: TextStyle;
}
export interface DataLabels {
  showVal: boolean;
  showPercent: boolean;
  showCatName: boolean;
  showSerName: boolean;
  pos?: string;
  style: TextStyle;
  formatCode?: string;
}
export interface Marker {
  symbol: string;
  size: number;
  fill?: string;
  stroke?: string;
}
export interface Series {
  index: number;
  name: string;
  categories: string[];
  values: (number | null)[];
  xValues?: (number | null)[];
  formatCode: string;
  fill?: string;
  stroke?: Stroke;
  marker: Marker | null;
  smooth: boolean;
  labels?: DataLabels;
  pointFills: Map<number, string>;
}
export type PlotType = 'bar' | 'line' | 'area' | 'pie' | 'doughnut' | 'scatter';
export interface Plot {
  type: PlotType;
  horizontal: boolean;
  grouping: 'clustered' | 'stacked' | 'percentStacked' | 'standard';
  gapWidth: number;
  overlap: number;
  varyColors: boolean;
  holeSize: number;
  firstSliceAng: number;
  markers: boolean;
  axIds: string[];
  series: Series[];
}
export interface Axis {
  id: string;
  kind: 'cat' | 'val' | 'date' | 'ser';
  pos: string; // b | l | r | t
  deleted: boolean;
  title?: Label;
  min?: number;
  max?: number;
  majorUnit?: number;
  reversed: boolean;
  gridlines?: Stroke;
  line?: Stroke;
  labelStyle: TextStyle;
  labelsShown: boolean;
  formatCode?: string;
  sourceLinked: boolean;
  crossBetween: 'between' | 'midCat';
}
export interface ChartModel {
  title?: Label;
  plots: Plot[];
  axes: Map<string, Axis>;
  legend?: { pos: string; style: TextStyle; hidden: Set<number> };
  dataTable?: { horz: boolean; vert: boolean; outline: boolean; keys: boolean; stroke: Stroke; style: TextStyle };
  fill: string;
  border?: Stroke;
  plotFill?: string;
  font: string;
  /** The document's theme, for Excel's automatic series colors. */
  theme: OfficeTheme;
  /** Set for a chart kind that is not drawn (its name, as the file has it). */
  unsupported?: string;
}

/** The default color of a chart's text. */
export const TEXT = '#595959';
