// What is read from an .xlsx/.xlsm file: cell styles, each sheet's layout, what floats over the cells, the workbook.

import { type ChartModel, type Stroke } from '../officeChart';
import { type ConditionalRule } from '../xlsxConditional';

export interface CellStyle {
  bg?: string; // CSS color
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  fontSizePt?: number;
  fontName?: string;
  hAlign?: string; // left | center | right | justify | fill | centerContinuous | general
  vAlign?: string; // top | center | bottom
  wrap?: boolean;
  indent?: number;
  borders?: Partial<Record<'top' | 'right' | 'bottom' | 'left', string>>; // CSS border shorthands
}

export interface SheetLayout {
  /** Cell reference ("B3") -> index into `WorkbookStyles.xfs`. */
  cellStyle: Map<string, number>;
  /** 0-based column -> width in px, and whether it is hidden. */
  cols: Map<number, { widthPx?: number; hidden?: boolean }>;
  /** 0-based row -> height in px, and whether it is hidden. */
  rows: Map<number, { heightPx?: number; hidden?: boolean }>;
  defaultColWidthPx: number;
  defaultRowHeightPx: number;
  showGridLines: boolean;
  /** Conditional formatting rules, as the sheet lists them. */
  conditional: ConditionalRule[];
  /** Charts, pictures and text boxes over the cells. */
  drawings: SheetDrawing[];
}

/** Where a drawing sits: a cell (0-based) plus an offset into it, in px. */
export interface CellAnchor {
  col: number;
  row: number;
  dx: number;
  dy: number;
}
export interface SheetDrawing {
  from: CellAnchor;
  /** The bottom-right corner, for drawings that stretch with their cells. */
  to?: CellAnchor;
  /** The size in px, for drawings anchored by one corner. */
  size?: { w: number; h: number };
  kind: 'chart' | 'image' | 'shape';
  chart?: ChartModel;
  /** A picture, as a data: URL. */
  src?: string;
  shape?: { fill?: string; stroke?: Stroke; round: boolean; ellipse: boolean; paragraphs: { text: string; align: string }[]; text: { sizePt: number; color: string; bold: boolean; italic: boolean }; vAlign: string };
  name?: string;
}

export interface WorkbookStyles {
  xfs: CellStyle[];
  /** The formats conditional rules apply (`dxfId`). */
  dxfs: CellStyle[];
  /** Sheet name -> its layout. */
  sheets: Map<string, SheetLayout>;
}
