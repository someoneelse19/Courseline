import JSZip from 'jszip';
import { drawingColor, fillOf, parseChart, strokeOf, type OfficeTheme } from '../officeChart';
import type { CellAnchor, SheetDrawing } from './types';
import { all, kid, kids, parse } from './xml';

// --- drawings (charts, pictures, text boxes) -------------------------------------------------------------------------

const EMU_PER_PX = 9525;
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };

/** A part's relationships: id -> the target's path inside the zip. */
export async function relsOf(zip: JSZip, partPath: string): Promise<Map<string, string>> {
  const dir = partPath.slice(0, partPath.lastIndexOf('/') + 1);
  const relsPath = `${dir}_rels/${partPath.slice(dir.length)}.rels`;
  const xml = await zip.file(relsPath)?.async('string');
  const out = new Map<string, string>();
  if (!xml) return out;
  for (const r of all(parse(xml), 'Relationship')) {
    if (r.getAttribute('TargetMode') === 'External') continue;
    out.set(r.getAttribute('Id') ?? '', resolvePath(dir, r.getAttribute('Target') ?? ''));
  }
  return out;
}
/** A relationship target relative to `dir` ("../charts/chart1.xml" from "xl/drawings/") as a zip path. */
export function resolvePath(dir: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = dir.split('/').filter(Boolean);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

function anchorOf(el: Element | undefined): CellAnchor | undefined {
  if (!el) return undefined;
  const n = (name: string) => Number(kid(el, name)?.textContent ?? 0) || 0;
  return { col: n('col'), row: n('row'), dx: n('colOff') / EMU_PER_PX, dy: n('rowOff') / EMU_PER_PX };
}

/** The picture, chart or text box in one anchor (the first one it holds; groups are not drawn). */
async function drawingContent(el: Element, zip: JSZip, rels: Map<string, string>, theme: OfficeTheme): Promise<Omit<SheetDrawing, 'from' | 'to' | 'size'> | null> {
  for (const child of el.children) {
    switch (child.localName) {
      case 'AlternateContent': {
        // Newer kinds of chart (waterfall, histogram, map...) come as a choice with an old-Excel fallback.
        const choice = kid(child, 'Choice');
        const frame = kid(choice, 'graphicFrame');
        const data = frame?.getElementsByTagNameNS('*', 'graphicData')[0];
        if (data && /chartex|2014\/chartex/.test(data.getAttribute('uri') ?? '')) return { kind: 'chart', chart: { ...parseChart('<c:chartSpace xmlns:c="x"/>', theme), unsupported: 'newer Office' } };
        const inner = choice ? await drawingContent(choice, zip, rels, theme) : null;
        if (inner) return inner;
        const fallback = kid(child, 'Fallback');
        if (fallback) return drawingContent(fallback, zip, rels, theme);
        break;
      }
      case 'graphicFrame': {
        const chartRef = child.getElementsByTagNameNS('*', 'chart')[0];
        const id = chartRef?.getAttributeNS(NS_REL, 'id') ?? chartRef?.getAttribute('r:id');
        const target = id ? rels.get(id) : undefined;
        const xml = target ? await zip.file(target)?.async('string') : undefined;
        if (xml) return { kind: 'chart', chart: parseChart(xml, theme), name: child.getElementsByTagNameNS('*', 'cNvPr')[0]?.getAttribute('name') ?? undefined };
        break;
      }
      case 'pic': {
        const blip = child.getElementsByTagNameNS('*', 'blip')[0];
        const id = blip?.getAttributeNS(NS_REL, 'embed') ?? blip?.getAttribute('r:embed');
        const target = id ? rels.get(id) : undefined;
        const type = target ? IMAGE_TYPES[target.split('.').pop()!.toLowerCase()] : undefined;
        const file = target && type ? zip.file(target) : null;
        // An SVG picture could carry script: shown through <img>, which never runs it.
        if (file) return { kind: 'image', src: `data:${type};base64,${await file.async('base64')}`, name: child.getElementsByTagNameNS('*', 'cNvPr')[0]?.getAttribute('descr') ?? undefined };
        break;
      }
      case 'sp': {
        const spPr = kid(child, 'spPr');
        const geom = kid(spPr, 'prstGeom')?.getAttribute('prst') ?? 'rect';
        const body = kid(child, 'txBody');
        const paragraphs = kids(body, 'p').map((p) => ({
          text: [...p.children].filter((r) => r.localName === 'r' || r.localName === 'fld' || r.localName === 'br').map((r) => (r.localName === 'br' ? '\n' : (kid(r, 't')?.textContent ?? ''))).join(''),
          align: kid(p, 'pPr')?.getAttribute('algn') ?? 'l',
        }));
        const rPr = body?.getElementsByTagNameNS('*', 'rPr')[0] ?? body?.getElementsByTagNameNS('*', 'defRPr')[0];
        // The shape's style (<xdr:style>) gives the colors the file leaves automatic: fillRef / lnRef / fontRef.
        const style = kid(child, 'style');
        const styleColor = (ref: string) => drawingColor([...(kid(style, ref)?.children ?? [])][0], theme);
        const fill = fillOf(spPr, theme) ?? styleColor('fillRef');
        const stroke = strokeOf(spPr, theme) ?? (style ? { color: styleColor('lnRef') ?? '#000000', width: 1 } : undefined);
        const sz = Number(rPr?.getAttribute('sz'));
        const textColor = fillOf(rPr ?? undefined, theme);
        return {
          kind: 'shape',
          shape: {
            fill,
            stroke: stroke && stroke.color === 'auto' ? { ...stroke, color: '#000000' } : stroke,
            round: geom === 'roundRect',
            ellipse: geom === 'ellipse',
            paragraphs,
            text: {
              sizePt: sz > 0 ? sz / 100 : 11,
              color: textColor && textColor !== 'none' ? textColor : (styleColor('fontRef') ?? '#000000'),
              bold: rPr?.getAttribute('b') === '1',
              italic: rPr?.getAttribute('i') === '1',
            },
            vAlign: kid(body, 'bodyPr')?.getAttribute('anchor') ?? 't',
          },
        };
      }
    }
  }
  return null;
}

/** A sheet's drawing part: every anchored chart, picture and text box. */
export async function readDrawings(zip: JSZip, drawingPath: string, theme: OfficeTheme): Promise<SheetDrawing[]> {
  const xml = await zip.file(drawingPath)?.async('string');
  if (!xml) return [];
  const rels = await relsOf(zip, drawingPath);
  const out: SheetDrawing[] = [];
  for (const a of parse(xml).documentElement.children) {
    if (!['twoCellAnchor', 'oneCellAnchor', 'absoluteAnchor'].includes(a.localName)) continue;
    const content = await drawingContent(a, zip, rels, theme).catch(() => null);
    if (!content) continue;
    const ext = kid(a, 'ext');
    const size = ext ? { w: Number(ext.getAttribute('cx')) / EMU_PER_PX, h: Number(ext.getAttribute('cy')) / EMU_PER_PX } : undefined;
    if (a.localName === 'absoluteAnchor') {
      const pos = kid(a, 'pos');
      if (!size) continue;
      // Rare: placed in px from the sheet's corner. Expressed as an offset from A1.
      out.push({ ...content, from: { col: 0, row: 0, dx: Number(pos?.getAttribute('x') ?? 0) / EMU_PER_PX, dy: Number(pos?.getAttribute('y') ?? 0) / EMU_PER_PX }, size });
      continue;
    }
    const from = anchorOf(kid(a, 'from'));
    if (!from) continue;
    out.push({ ...content, from, to: a.localName === 'twoCellAnchor' ? anchorOf(kid(a, 'to')) : undefined, size: a.localName === 'oneCellAnchor' ? size : undefined });
  }
  return out;
}

/** The formatting of every sheet of an .xlsx/.xlsm file, or null when it is not one (an .xls, .ods or .csv). */
