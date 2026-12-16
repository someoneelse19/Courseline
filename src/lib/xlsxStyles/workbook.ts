// Cell formatting from an .xlsx/.xlsm file: fills, fonts, borders, alignment, column widths, row heights, gridlines,
// conditional formatting rules (evaluated in lib/xlsxConditional.ts), and what floats over the cells: charts (drawn by
// lib/officeChart.ts), pictures and text boxes. SheetJS (community edition) reads values and number formats but none of
// this, so the viewer reads the parts of the file that hold it (xl/styles.xml, the theme, each sheet's XML, its drawing
// and chart parts) here and draws the sheet itself. Pure (JSZip and DOMParser only), so it can be tested.
import JSZip from 'jszip';
import { readOfficeTheme } from '../officeChart';
import { readTheme } from './colors';
import { readDrawings, relsOf } from './drawings';
import { readSheet } from './sheet';
import { readDxfs, readStyles } from './styles';
import type { WorkbookStyles } from './types';
import { all, parse } from './xml';


export async function readWorkbookStyles(bytes: ArrayBuffer, maxRows = Infinity): Promise<WorkbookStyles | null> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return null; // not a zip: an older or other format
  }
  const text = async (path: string) => (await zip.file(path)?.async('string')) ?? null;
  const workbookXml = await text('xl/workbook.xml');
  if (!workbookXml) return null;
  const themeXml = await text('xl/theme/theme1.xml');
  const theme = readTheme(themeXml);
  const officeTheme = readOfficeTheme(themeXml);
  const stylesXml = await text('xl/styles.xml');
  const xfs = readStyles(stylesXml, theme);
  const dxfs = readDxfs(stylesXml, theme);

  // Sheet names -> their files, through the workbook's relationships.
  const rels = new Map<string, string>();
  const relsXml = await text('xl/_rels/workbook.xml.rels');
  if (relsXml) for (const r of all(parse(relsXml), 'Relationship')) rels.set(r.getAttribute('Id') ?? '', r.getAttribute('Target') ?? '');
  const sheets: WorkbookStyles['sheets'] = new Map();
  for (const s of all(parse(workbookXml), 'sheet')) {
    const name = s.getAttribute('name');
    const id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? s.getAttribute('r:id');
    const target = id ? rels.get(id) : undefined;
    if (!name || !target) continue;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    const xml = await text(path);
    if (!xml) continue;
    const layout = readSheet(xml, maxRows, theme);
    // Its drawing part, through the sheet's relationships.
    const drawingId = xml.match(/<(?:\w+:)?drawing\b[^>]*\br:id="([^"]+)"/)?.[1];
    if (drawingId) {
      const target = (await relsOf(zip, path)).get(drawingId);
      if (target) layout.drawings = await readDrawings(zip, target, officeTheme).catch(() => []);
    }
    sheets.set(name, layout);
  }
  return { xfs, dxfs, sheets };
}
