// Gets a Word document ready for docx-preview, which leaves some things out or draws them wrongly:
// - bullets and symbols set in Symbol or Wingdings become ordinary characters (browsers show those fonts as empty boxes);
// - content controls (w:sdt) are opened up: inside table cells the library drops them with everything in them;
// - drawn shapes, and groups of shapes and pictures such as icons, become SVG pictures.
// tidyDocument() then fixes the look of the finished preview: default text size, list indents, the space around
// bordered headings, line spacing and fixed column widths.
import type JSZip from 'jszip';
import { declareSvg, picture } from './docxCharts';
import { drawingColor, readOfficeTheme, textWidth, type OfficeTheme } from './officeChart';
import { withFontFallback } from './officeFonts';
import { isSymbolFont, symbolText } from './symbolFonts';
import { resolvePath } from './xlsxStyles';

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const NS_MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const IMAGE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const EMU_PER_PX = 9525;

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const kids = (el: Element | null | undefined, name: string) => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
const kid = (el: Element | null | undefined, ...names: string[]): Element | undefined => names.reduce<Element | undefined>((e, n) => kids(e, n)[0], el ?? undefined);
const wAttr = (el: Element | undefined, name: string) => el?.getAttributeNS(NS_W, name) ?? null;
const num = (el: Element | undefined, name: string) => Number(el?.getAttribute(name) ?? 0) || 0;
const all = (root: Document | Element, ns: string, name: string) => Array.from(root.getElementsByTagNameNS(ns, name));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** What the finished preview needs to know about the document. */
export interface DocumentLook {
  /** Per style id: space above and below inside its borders (points), and whether it drops the space between equals. */
  styles: Map<string, { padTop: number; padBottom: number; tight: boolean }>;
  /** Per table of the body, in order: whether its columns are fixed. */
  fixedTables: boolean[];
  /** The text size when nothing says one (points). */
  defaultSize: number;
}

/** Rewrites the document in `zip` for the library. */
export async function prepareDocument(zip: JSZip): Promise<DocumentLook> {
  const theme = readOfficeTheme(await zip.file('word/theme/theme1.xml')?.async('string'));
  const serializer = new XMLSerializer();
  let pictures = 0;

  const numbering = await zip.file('word/numbering.xml')?.async('string');
  if (numbering) {
    const doc = parse(numbering);
    for (const level of all(doc, NS_W, 'lvl')) fixBullet(level);
    zip.file('word/numbering.xml', serializer.serializeToString(doc));
  }

  let fixedTables: boolean[] = [];
  for (const part of Object.keys(zip.files).filter((p) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(p))) {
    const xml = await zip.file(part)!.async('string');
    const doc = parse(xml);
    if (doc.getElementsByTagName('parsererror').length) continue;
    openControls(doc);
    fixSymbols(doc);
    pictures += await drawShapes(zip, part, doc, theme, pictures);
    if (part === 'word/document.xml') fixedTables = all(doc, NS_W, 'tbl').map((t) => wAttr(kid(t, 'tblPr', 'tblLayout'), 'type') === 'fixed');
    zip.file(part, serializer.serializeToString(doc));
  }
  if (pictures) await declareSvg(zip);
  return { ...readStyles(parse((await zip.file('word/styles.xml')?.async('string')) ?? '<styles/>')), fixedTables };
}

// --- text -----------------------------------------------------------------------------------------------------------

function fixBullet(level: Element) {
  const text = kid(level, 'lvlText');
  const fonts = kid(level, 'rPr', 'rFonts');
  const font = wAttr(fonts, 'ascii') ?? wAttr(fonts, 'hAnsi') ?? undefined;
  const before = wAttr(text, 'val');
  if (!text || !before || wAttr(kid(level, 'numFmt'), 'val') !== 'bullet') return;
  text.setAttributeNS(NS_W, 'w:val', symbolText(before, font));
  // The character is an ordinary one now. Arial's bullets are the size of Symbol's; a text font's can be mere dots.
  if (isSymbolFont(font)) for (const name of ['ascii', 'hAnsi', 'cs']) fonts?.setAttributeNS(NS_W, `w:${name}`, 'Arial');
}

function openControls(doc: Document) {
  for (let sdt = all(doc, NS_W, 'sdt')[0]; sdt; sdt = all(doc, NS_W, 'sdt')[0]) sdt.replaceWith(...Array.from(kid(sdt, 'sdtContent')?.childNodes ?? []));
}

function fixSymbols(doc: Document) {
  for (const sym of all(doc, NS_W, 'sym')) {
    const code = parseInt(wAttr(sym, 'char') ?? '', 16);
    const font = wAttr(sym, 'font') ?? undefined;
    if (!Number.isFinite(code) || !isSymbolFont(font)) continue;
    const t = doc.createElementNS(NS_W, 'w:t');
    t.textContent = symbolText(String.fromCharCode(code), font);
    sym.replaceWith(t);
  }
  for (const run of all(doc, NS_W, 'r')) {
    const fonts = kid(run, 'rPr', 'rFonts');
    const font = wAttr(fonts, 'ascii') ?? undefined;
    const inSymbols = isSymbolFont(font);
    for (const t of kids(run, 't')) if (inSymbols || /[-]/.test(t.textContent ?? '')) t.textContent = symbolText(t.textContent ?? '', font);
    if (inSymbols) fonts?.remove();
  }
}

// --- shapes ---------------------------------------------------------------------------------------------------------

/** Draws the shapes the library cannot: groups, and single shapes without text (a text box's text stays text). */
async function drawShapes(zip: JSZip, part: string, doc: Document, theme: OfficeTheme, start: number): Promise<number> {
  const relsPath = part.replace(/([^/]+)$/, '_rels/$1.rels');
  const relsDoc = parse((await zip.file(relsPath)?.async('string')) ?? `<Relationships xmlns="${NS_PKG_REL}"/>`);
  const targets = new Map(all(relsDoc, NS_PKG_REL, 'Relationship').filter((r) => r.getAttribute('TargetMode') !== 'External').map((r) => [r.getAttribute('Id') ?? '', resolvePath('word/', r.getAttribute('Target') ?? '')]));
  let drawn = 0;
  for (const alternate of all(doc, NS_MC, 'AlternateContent')) {
    const drawing = kid(kid(alternate, 'Choice'), 'drawing');
    const holder = drawing && Array.from(drawing.children).find((c) => c.localName === 'inline' || c.localName === 'anchor');
    const data = kid(holder, 'graphic', 'graphicData');
    const shape = data && Array.from(data.children)[0];
    if (!drawing || !holder || !data || !shape) continue;
    if (shape.localName !== 'wgp' && !(shape.localName === 'wsp' && !kid(shape, 'txbx'))) continue;
    if (longText(shape)) continue;
    const extent = kid(holder, 'extent');
    // A straight line has no height (or width) of its own; a picture of it needs the room its stroke takes.
    const [cx, cy] = [Math.max(num(extent, 'cx'), 12_700), Math.max(num(extent, 'cy'), 12_700)];
    const body = await drawNode(shape, { zip, theme, targets });
    if (!body) continue;
    const name = `courseline-shape-${start + ++drawn}`;
    zip.file(
      `word/media/${name}.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${r2(cx / EMU_PER_PX)}" height="${r2(cy / EMU_PER_PX)}" viewBox="0 0 ${cx} ${cy}" overflow="visible">${body}</svg>`,
    );
    const rel = relsDoc.createElementNS(NS_PKG_REL, 'Relationship');
    rel.setAttribute('Id', name);
    rel.setAttribute('Type', IMAGE_REL);
    rel.setAttribute('Target', `media/${name}.svg`);
    relsDoc.documentElement.append(rel);
    extent?.setAttribute('cx', String(cx));
    extent?.setAttribute('cy', String(cy));
    data.replaceChildren(picture(doc, name, cx, cy, start + drawn));
    data.setAttribute('uri', NS_PIC);
    alternate.replaceWith(drawing);
  }
  if (drawn) zip.file(relsPath, new XMLSerializer().serializeToString(relsDoc));
  return drawn;
}

/** Text that would have to wrap like a document's: better left to the library. */
const longText = (shape: Element) => all(shape, NS_W, 'txbxContent').some((box) => (box.textContent ?? '').trim().length > 60);

interface Drawing {
  zip: JSZip;
  theme: OfficeTheme;
  targets: Map<string, string>;
}

async function drawNode(node: Element, d: Drawing): Promise<string> {
  if (node.localName === 'wgp' || node.localName === 'grpSp') {
    const xfrm = kid(node, 'grpSpPr', 'xfrm');
    const [off, ext, chOff, chExt] = ['off', 'ext', 'chOff', 'chExt'].map((n) => kid(xfrm, n));
    const inner = (await Promise.all(Array.from(node.children, (c) => (['wsp', 'pic', 'grpSp'].includes(c.localName) ? drawNode(c, d) : '')))).join('');
    if (!inner) return '';
    const scale = (a: number, b: number) => (a && b ? a / b : 1);
    return `<g transform="${turn(xfrm)}translate(${num(off, 'x')} ${num(off, 'y')}) scale(${scale(num(ext, 'cx'), num(chExt, 'cx'))} ${scale(num(ext, 'cy'), num(chExt, 'cy'))}) translate(${-num(chOff, 'x')} ${-num(chOff, 'y')})">${inner}</g>`;
  }
  if (node.localName === 'pic') return drawPicture(node, d);
  if (node.localName === 'wsp') return drawShape(node, d);
  return '';
}

/** Flips and turns a shape about its middle. */
function turn(xfrm: Element | undefined): string {
  const [off, ext] = [kid(xfrm, 'off'), kid(xfrm, 'ext')];
  const [x, y] = [num(off, 'x') + num(ext, 'cx') / 2, num(off, 'y') + num(ext, 'cy') / 2];
  const flip = [xfrm?.getAttribute('flipH') === '1' ? -1 : 1, xfrm?.getAttribute('flipV') === '1' ? -1 : 1];
  const rot = num(xfrm, 'rot') / 60_000;
  return rot || flip[0] < 0 || flip[1] < 0 ? `translate(${x} ${y}) rotate(${rot}) scale(${flip.join(' ')}) translate(${-x} ${-y}) ` : '';
}

const colorOf = (holder: Element | undefined, theme: OfficeTheme) => drawingColor(Array.from(holder?.children ?? []).find((c) => c.localName.endsWith('Clr')), theme);

function outline(spPr: Element | undefined, w: number, h: number): string {
  const geometry = kid(spPr, 'custGeom');
  if (geometry)
    return kids(kid(geometry, 'pathLst'), 'path')
      .map((path) => {
        const [sx, sy] = [w / (num(path, 'w') || w || 1), h / (num(path, 'h') || h || 1)];
        const points = (el: Element) => kids(el, 'pt').map((p) => `${r2(num(p, 'x') * sx)} ${r2(num(p, 'y') * sy)}`).join(' ');
        const letters: Record<string, string> = { moveTo: 'M', lnTo: 'L', cubicBezTo: 'C', quadBezTo: 'Q' };
        return Array.from(path.children, (c) => (c.localName === 'close' ? 'Z' : letters[c.localName] ? letters[c.localName] + points(c) : '')).join('');
      })
      .join('');
  const prst = kid(spPr, 'prstGeom')?.getAttribute('prst') ?? 'rect';
  const ellipse = `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`;
  switch (prst) {
    case 'ellipse':
      return ellipse;
    case 'line':
    case 'straightConnector1':
      return `M0 0L${w} ${h}`;
    case 'triangle':
      return `M${w / 2} 0L${w} ${h}L0 ${h}Z`;
    case 'diamond':
      return `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z`;
    case 'roundRect': {
      const r = Math.min(w, h) / 6;
      return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    }
    default:
      return `M0 0H${w}V${h}H0Z`;
  }
}

function drawShape(node: Element, d: Drawing): string {
  const spPr = kid(node, 'spPr');
  const xfrm = kid(spPr, 'xfrm');
  const [w, h] = [num(kid(xfrm, 'ext'), 'cx'), num(kid(xfrm, 'ext'), 'cy')];
  const style = kid(node, 'style');
  const reference = (name: string) => {
    const ref = kid(style, name);
    return ref && ref.getAttribute('idx') !== '0' ? colorOf(ref, d.theme) : undefined;
  };
  const isLine = /^(line|straightConnector1)$/.test(kid(spPr, 'prstGeom')?.getAttribute('prst') ?? '');
  const fill = isLine || kid(spPr, 'noFill') ? undefined : kid(spPr, 'solidFill') ? colorOf(kid(spPr, 'solidFill'), d.theme) : kid(spPr, 'gradFill') ? colorOf(kid(spPr, 'gradFill', 'gsLst', 'gs'), d.theme) : reference('fillRef');
  const ln = kid(spPr, 'ln');
  const stroke = kid(ln, 'noFill') ? undefined : kid(ln, 'solidFill') ? colorOf(kid(ln, 'solidFill'), d.theme) : reference('lnRef');
  const strokeWidth = (ln?.hasAttribute('w') ? num(ln, 'w') : 9525) / EMU_PER_PX;
  const path = fill || stroke ? `<path d="${outline(spPr, w, h)}" fill="${fill ?? 'none'}"${fill ? ' fill-rule="evenodd"' : ''}${stroke ? ` stroke="${stroke}" stroke-width="${Math.max(strokeWidth, 0.5)}" vector-effect="non-scaling-stroke"` : ''}/>` : '';
  const text = drawWords(node, w, h, d.theme);
  if (!path && !text) return '';
  return `<g transform="${turn(xfrm)}translate(${num(kid(xfrm, 'off'), 'x')} ${num(kid(xfrm, 'off'), 'y')})">${path}${text}</g>`;
}

/** The few words an icon carries, a line per paragraph. A group's own units are unknown here, so sizes come from its height. */
function drawWords(node: Element, w: number, h: number, theme: OfficeTheme): string {
  const paragraphs = all(node, NS_W, 'p').filter((p) => (p.textContent ?? '').trim());
  if (!paragraphs.length) return '';
  const lines = paragraphs.map((p) => {
    const rPr = kid(all(p, NS_W, 'r').find((r) => kid(r, 't')), 'rPr');
    const themed = wAttr(kid(rPr, 'color'), 'themeColor');
    const hex = wAttr(kid(rPr, 'color'), 'val');
    return {
      text: all(p, NS_W, 't').map((t) => t.textContent).join(''),
      bold: !!kid(rPr, 'b') && wAttr(kid(rPr, 'b'), 'val') !== '0',
      color: themed && theme.colors[themed] ? `#${theme.colors[themed]}` : hex && /^[0-9a-f]{6}$/i.test(hex) ? `#${hex}` : '#000000',
      font: wAttr(kid(rPr, 'rFonts'), 'ascii') ?? theme.minorFont,
      align: wAttr(kid(p, 'pPr', 'jc'), 'val') ?? 'center',
    };
  });
  const widest = Math.max(...lines.map((l) => textWidth(l.text, { sizePt: 75, color: '', bold: l.bold, italic: false }) / 100));
  const size = Math.min((h * 0.58) / lines.length, (w * 0.8) / (widest || 1));
  return lines
    .map((l, i) => {
      const x = l.align === 'left' || l.align === 'start' ? w * 0.1 : l.align === 'right' || l.align === 'end' ? w * 0.9 : w / 2;
      const anchor = x < w / 2 ? 'start' : x > w / 2 ? 'end' : 'middle';
      const y = h / 2 + (i - (lines.length - 1) / 2) * size * 1.2 + size * 0.33;
      return `<text x="${r2(x)}" y="${r2(y)}" font-size="${r2(size)}" font-family="${esc(withFontFallback(`'${l.font}'`))}" text-anchor="${anchor}" fill="${l.color}"${l.bold ? ' font-weight="bold"' : ''}>${esc(l.text)}</text>`;
    })
    .join('');
}

const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };
let pictureIds = 0;

async function drawPicture(node: Element, d: Drawing): Promise<string> {
  const blip = kid(node, 'blipFill', 'blip');
  const target = d.targets.get(blip?.getAttributeNS(NS_R, 'embed') ?? '');
  const type = IMAGE_TYPES[target?.split('.').pop()?.toLowerCase() ?? ''];
  const bytes = target && type ? await d.zip.file(target)?.async('base64') : undefined;
  if (!bytes) return '';
  const spPr = kid(node, 'spPr');
  const xfrm = kid(spPr, 'xfrm');
  const [x, y, w, h] = [num(kid(xfrm, 'off'), 'x'), num(kid(xfrm, 'off'), 'y'), num(kid(xfrm, 'ext'), 'cx'), num(kid(xfrm, 'ext'), 'cy')];
  const id = `p${++pictureIds}`;
  const crop = kid(node, 'blipFill', 'srcRect');
  const [l, t, r, b] = ['l', 't', 'r', 'b'].map((n) => num(crop, n) / 100_000);
  const [fw, fh] = [w / (1 - l - r || 1), h / (1 - t - b || 1)];
  const duotone = kid(blip, 'duotone');
  const [dark, light] = Array.from(duotone?.children ?? [], (c) => drawingColor(c, d.theme));
  let filter = '';
  if (dark && light && /^#[0-9a-f]{6}$/i.test(dark) && /^#[0-9a-f]{6}$/i.test(light)) {
    // Two colors: black becomes the first, white the second.
    const part = (hex: string, i: number) => r2(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255);
    filter = `<filter id="${id}d" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0"/><feComponentTransfer>${['R', 'G', 'B'].map((c, i) => `<feFunc${c} type="table" tableValues="${part(dark, i)} ${part(light, i)}"/>`).join('')}</feComponentTransfer></filter>`;
  }
  return `<g transform="${turn(xfrm)}translate(${x} ${y})"><defs><clipPath id="${id}"><path d="${outline(spPr, w, h)}"/></clipPath>${filter}</defs><g clip-path="url(#${id})"><image x="${r2(-l * fw)}" y="${r2(-t * fh)}" width="${r2(fw)}" height="${r2(fh)}" preserveAspectRatio="none" href="data:${type};base64,${bytes}"${filter ? ` filter="url(#${id}d)"` : ''}/></g></g>`;
}

// --- styles ---------------------------------------------------------------------------------------------------------

function readStyles(doc: Document): Pick<DocumentLook, 'styles' | 'defaultSize'> {
  const byId = new Map(all(doc, NS_W, 'style').map((s) => [wAttr(s, 'styleId') ?? '', s]));
  /** The first style in the chain of parents that says something. */
  const inherited = <T>(id: string, read: (pPr: Element | undefined) => T | undefined): T | undefined => {
    for (let at: string | null = id, hops = 0; at && hops < 20; hops++) {
      const style = byId.get(at);
      const v = read(kid(style, 'pPr'));
      if (v !== undefined) return v;
      at = wAttr(kid(style, 'basedOn'), 'val');
    }
    return undefined;
  };
  const styles: DocumentLook['styles'] = new Map();
  for (const [id, style] of byId) {
    if (wAttr(style, 'type') !== 'paragraph') continue;
    const space = (side: string) =>
      inherited(id, (pPr) => {
        const edge = kid(pPr, 'pBdr', side);
        return edge ? (/^(nil|none)$/.test(wAttr(edge, 'val') ?? '') ? 0 : Number(wAttr(edge, 'space') ?? 0) || 0) : undefined;
      }) ?? 0;
    const tight = inherited(id, (pPr) => {
      const el = kid(pPr, 'contextualSpacing');
      return el ? !/^(0|false|off)$/.test(wAttr(el, 'val') ?? '') : undefined;
    });
    styles.set(id, { padTop: space('top'), padBottom: space('bottom'), tight: !!tight });
  }
  const size = Number(wAttr(kid(doc.documentElement, 'docDefaults', 'rPrDefault', 'rPr', 'sz'), 'val')) / 2;
  return { styles, defaultSize: size > 0 ? size : 10 };
}

/** The class docx-preview gives a style (its own rule). */
const styleClass = (id: string) => `docx_${id.replace(/[ .]+/g, '-').replace(/[&]+/g, 'and').toLowerCase()}`;

const selectorOf = (name: string) => name.replace(/[^\w\u0080-\uffff-]/g, '\\$&');

/** The rules the finished preview needs, given the library's own style sheet. */
export function documentCss(look: DocumentLook, librarySheet: string): string {
  const css = [`.docx-wrapper > section.docx { font-size: ${look.defaultSize}pt; }`];
  // The library hyphenates every paragraph; Word does not (unless the document turns it on), so words would break where
  // they do not in Word ("PRELIMI-NARY").
  css.push('.docx { hyphens: manual; }');
  for (const [id, s] of look.styles) {
    const p = `.docx p.${selectorOf(styleClass(id))}`;
    if (s.padTop || s.padBottom) css.push(`${p} { padding-top: ${s.padTop}pt; padding-bottom: ${s.padBottom}pt; }`);
    if (s.tight) css.push(`${p}:has(+ p.${selectorOf(styleClass(id))}) { margin-bottom: 0 !important; }`, `${p} + p.${selectorOf(styleClass(id))} { margin-top: 0 !important; }`);
  }
  // The number or bullet takes exactly the hanging indent, so that the text after it lines up with the lines below.
  for (const [, selector, body] of librarySheet.matchAll(/(p\.docx-num-\d+-\d+)\s*{([^}]*text-indent:[^}]*)}/g)) {
    const hanging = /text-indent:\s*-([\d.]+)pt/.exec(body)?.[1];
    if (hanging) css.push(`${selector}:before { display: inline-block; box-sizing: border-box; min-width: ${hanging}pt; padding-right: 2pt; text-indent: 0; text-align: left; }`);
  }
  return css.join('\n');
}

/** Single spacing in Word is the font's own line height; the library takes it for the size of the letters. */
export const scaleLineHeights = (css: string, share: number) => css.replace(/line-height:\s*([\d.]+)\s*(?=;|}|$)/g, (_, n: string) => `line-height: ${r2(Number(n) * share)}`);

function naturalLine(family: string): number {
  try {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return 1.15;
    context.font = `100px ${family}`;
    const m = context.measureText('Ag');
    const share = (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100;
    return share > 0.9 && share < 2 ? share : 1.15;
  } catch {
    return 1.15;
  }
}

/** Repairs the finished preview. Call after the fonts have their stand-ins. */
export function tidyDocument(host: HTMLElement, look: DocumentLook) {
  const sheets = Array.from(host.querySelectorAll('style'));
  const librarySheet = sheets.map((s) => s.textContent ?? '').join('\n');
  const firstText = Array.from(host.querySelectorAll('.docx p span')).find((s) => s.textContent?.trim());
  const share = naturalLine((firstText && getComputedStyle(firstText).fontFamily) || 'Arial');
  sheets.forEach((s) => (s.textContent = scaleLineHeights(s.textContent ?? '', share)));
  host.querySelectorAll<HTMLElement>('p[style*="line-height"]').forEach((p) => {
    if (/^[\d.]+$/.test(p.style.lineHeight)) p.style.lineHeight = String(r2(Number(p.style.lineHeight) * share));
  });
  const style = document.createElement('style');
  style.textContent = documentCss(look, librarySheet);
  host.append(style);

  const tables = Array.from(host.querySelectorAll<HTMLElement>('.docx-wrapper > section > article table'));
  if (tables.length === look.fixedTables.length)
    tables.forEach((table, i) => {
      if (!look.fixedTables[i]) return;
      table.style.tableLayout = 'fixed';
      table.style.overflowWrap = 'break-word';
    });
}
