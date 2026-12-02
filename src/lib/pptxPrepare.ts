// Gets a PowerPoint deck ready for pptx-preview. The library misreads parts of the file or draws them wrongly, so what it
// is given is a copy with those parts written the way it understands:
// - every text is read here and drawn by lib/pptxText.ts;
// - a table with one column gets a second, empty one (the library skips a lone column's width);
// - pictures that are flipped or turned are put in a group, which the library does flip and turn;
// - a drawing made of several outlines becomes one outline, and shapes the library does not know (bent connectors, braces,
//   brackets) become drawings;
// - "no outline" and "no fill" win over the shape's style;
// - shapes on masters and layouts are marked as drawn (PowerPoint draws them all; the library only marked ones).
// tidySlides() then fixes what can only be fixed once the slides are drawn.
import type JSZip from 'jszip';
import { DEFAULT_THEME, readOfficeTheme, type OfficeTheme } from './officeChart';
import { relOfType, relsOf } from './pptxCharts';
import { drawTexts, kid, kids, markText, readTextBody, type TextBody, type TextContext } from './pptxText';

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export interface PreparedDeck {
  texts: Map<number, TextBody>;
  firstNumber: number;
  /** Per slide: whether its master's and its layout's own drawings show. */
  shows: { master: boolean; layout: boolean }[];
}

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const all = (root: Document | Element, ns: string, name: string) => Array.from(root.getElementsByTagNameNS(ns, name));
const num = (el: Element | undefined, name: string) => Number(el?.getAttribute(name) ?? 0) || 0;

interface Part {
  path: string;
  doc: Document;
}

const DEFAULT_MAP: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
function colorMapOf(el: Element | undefined): Record<string, string> | undefined {
  if (!el) return undefined;
  return Object.fromEntries(Array.from(el.attributes, (a) => [a.name, a.value]));
}

/** A shape's placeholder, or undefined for an ordinary shape. */
const placeholderOf = (shape: Element): Element | undefined => {
  const nv = Array.from(shape.children).find((c) => /^nv\w*Pr$/.test(c.localName));
  return kid(nv, 'nvPr', 'ph');
};

const typeOf = (ph: Element) => ph.getAttribute('type') ?? 'obj';
/** Which of a master's placeholders a type takes after. */
const MASTER_TYPE: Record<string, string> = { ctrTitle: 'title', subTitle: 'body', obj: 'body', pic: 'body', tbl: 'body', chart: 'body', dgm: 'body', media: 'body', clipArt: 'body' };
const masterType = (type: string) => MASTER_TYPE[type] ?? type;

function findPlaceholder(part: Part | undefined, ph: Element, byIndex: boolean): Element | undefined {
  if (!part) return undefined;
  const shapes = all(part.doc, NS_P, 'ph').flatMap((p) => {
    const shape = p.parentElement?.parentElement?.parentElement;
    return shape ? [{ shape, ph: p }] : [];
  });
  if (byIndex) {
    const idx = ph.getAttribute('idx');
    const same = idx !== null ? shapes.find((s) => s.ph.getAttribute('idx') === idx) : undefined;
    if (same) return same.shape;
    const type = shapes.find((s) => typeOf(s.ph) === typeOf(ph)) ?? shapes.find((s) => masterType(typeOf(s.ph)) === masterType(typeOf(ph)) && idx === null);
    return type?.shape;
  }
  return shapes.find((s) => masterType(typeOf(s.ph)) === masterType(typeOf(ph)))?.shape;
}

/** Reads the deck, rewrites it for the library (in `zip`) and returns its texts. */
export async function prepareDeck(zip: JSZip): Promise<PreparedDeck> {
  const texts = new Map<number, TextBody>();
  const serializer = new XMLSerializer();
  const parts = new Map<string, Part>();
  const load = async (path: string | undefined): Promise<Part | undefined> => {
    if (!path) return undefined;
    const known = parts.get(path);
    if (known) return known;
    const xml = await zip.file(path)?.async('string');
    if (!xml) return undefined;
    const doc = parse(xml);
    if (doc.getElementsByTagName('parsererror').length) return undefined;
    const part = { path, doc };
    parts.set(path, part);
    return part;
  };

  const presentation = await load('ppt/presentation.xml');
  if (!presentation) return { texts, firstNumber: 1, shows: [] };
  const root = presentation.doc.documentElement;
  const defaultText = kid(root, 'defaultTextStyle');
  const firstNumber = Number(root.getAttribute('firstSlideNum') ?? 1);
  const presRels = await relsOf(zip, presentation.path);
  const slidePaths = all(presentation.doc, NS_P, 'sldId').map((s) => presRels.get(s.getAttributeNS(NS_R, 'id') ?? '')?.target);

  const themes = new Map<string, OfficeTheme>();
  const themeOf = async (master: Part | undefined): Promise<OfficeTheme> => {
    const path = master && relOfType(await relsOf(zip, master.path), 'theme');
    if (!path) return DEFAULT_THEME;
    if (!themes.has(path)) themes.set(path, readOfficeTheme(await zip.file(path)?.async('string')));
    return themes.get(path)!;
  };

  // First everything is read (a slide's text needs its layout's and master's styles as they were), then rewritten.
  interface Job {
    part: Part;
    layout?: Part;
    master?: Part;
    theme: OfficeTheme;
    colorMap: Record<string, string>;
  }
  const jobs = new Map<string, Job>();
  const shows: PreparedDeck['shows'] = [];
  for (const path of slidePaths) {
    const slide = await load(path);
    const layout = slide && (await load(relOfType(await relsOf(zip, slide.path), 'slideLayout')));
    const master = layout && (await load(relOfType(await relsOf(zip, layout.path), 'slideMaster')));
    const hides = (p: Part | undefined) => p?.doc.documentElement.getAttribute('showMasterSp') === '0';
    shows.push({ master: !hides(slide) && !hides(layout), layout: !hides(slide) });
    if (!slide) continue;
    const theme = await themeOf(master);
    const base = colorMapOf(master && kid(master.doc.documentElement, 'clrMap')) ?? DEFAULT_MAP;
    const override = (p: Part | undefined) => colorMapOf(kid(p?.doc.documentElement, 'clrMapOvr', 'overrideClrMapping'));
    if (master && !jobs.has(master.path)) jobs.set(master.path, { part: master, master, theme, colorMap: base });
    if (layout && !jobs.has(layout.path)) jobs.set(layout.path, { part: layout, layout, master, theme, colorMap: override(layout) ?? base });
    if (!jobs.has(slide.path)) jobs.set(slide.path, { part: slide, layout, master, theme, colorMap: override(slide) ?? override(layout) ?? base });
  }

  let key = 0;
  const marks: [Element, number][] = [];
  for (const job of jobs.values()) {
    const { part, layout, master, theme, colorMap } = job;
    const txStyles = kid(master?.doc.documentElement, 'txStyles');
    const plain = defaultText ?? kid(txStyles, 'otherStyle');

    for (const shape of all(part.doc, NS_P, 'sp')) {
      const txBody = kid(shape, 'txBody');
      if (!txBody) continue;
      const ph = placeholderOf(shape);
      const ctx: TextContext = { theme, colorMap, styles: plain ? [plain] : [], bodyPrs: [] };
      if (ph) {
        const kind = masterType(typeOf(ph));
        const own = kid(txStyles, kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle');
        const parents = [part === master ? undefined : findPlaceholder(master, ph, false), part === layout || part === master ? undefined : findPlaceholder(layout, ph, true)];
        ctx.styles = [...ctx.styles, own, ...parents.map((s) => kid(s, 'txBody', 'lstStyle'))].filter((e): e is Element => !!e);
        ctx.bodyPrs = parents.map((s) => kid(s, 'txBody', 'bodyPr')).filter((e): e is Element => !!e);
      } else ctx.fontRef = kid(shape, 'style', 'fontRef');
      texts.set(key, readTextBody(txBody, ctx));
      marks.push([txBody, key++]);
      // The box itself is the library's work: tell it what the shape inherits, or PowerPoint's own defaults.
      const bodyPr = kid(txBody, 'bodyPr');
      if (bodyPr) {
        const inherited = (name: string, dflt: string) => [...ctx.bodyPrs].reverse().map((b) => b.getAttribute(name)).find((v) => v !== null) ?? dflt;
        for (const [name, dflt] of [['anchor', 't'], ['lIns', '91440'], ['rIns', '91440'], ['tIns', '45720'], ['bIns', '45720']])
          if (!bodyPr.hasAttribute(name)) bodyPr.setAttribute(name, inherited(name, dflt));
      }
    }

    for (const table of all(part.doc, NS_A, 'tbl')) {
      const grid = kid(table, 'tblGrid');
      const columns = kids(grid, 'gridCol').map((c) => num(c, 'w') / 12700);
      for (const cell of all(table, NS_A, 'tc')) {
        const txBody = kid(cell, 'txBody');
        if (!txBody) continue;
        const tcPr = kid(cell, 'tcPr');
        const body = readTextBody(txBody, { theme, colorMap, styles: plain ? [plain] : [], bodyPrs: [], inTable: true });
        const anchor = tcPr?.getAttribute('anchor');
        texts.set(key, { ...body, wrap: true, anchor: anchor === 'ctr' || anchor === 'b' ? anchor : 't', columns });
        marks.push([txBody, key++]);
      }
    }
  }

  marks.forEach(([txBody, k]) => markText(txBody, k));
  for (const { part, master, layout } of jobs.values()) {
    rewriteShapes(part.doc, part === master || part === layout);
    zip.file(part.path, serializer.serializeToString(part.doc));
  }
  return { texts, firstNumber: Number.isFinite(firstNumber) ? firstNumber : 1, shows };
}

// --- rewriting ------------------------------------------------------------------------------------------------------

function rewriteShapes(doc: Document, shared: boolean) {
  for (const table of all(doc, NS_A, 'tbl')) {
    const grid = kid(table, 'tblGrid');
    if (grid && kids(grid, 'gridCol').length === 1) {
      const spare = doc.createElementNS(NS_A, 'a:gridCol');
      spare.setAttribute('w', '0');
      grid.append(spare);
    }
    for (const cell of all(table, NS_A, 'tc')) {
      let tcPr = kid(cell, 'tcPr');
      if (!tcPr) {
        tcPr = doc.createElementNS(NS_A, 'a:tcPr');
        cell.append(tcPr);
      }
      for (const [name, dflt] of [['marL', '91440'], ['marR', '91440'], ['marT', '45720'], ['marB', '45720']]) if (!tcPr.hasAttribute(name)) tcPr.setAttribute(name, dflt);
      for (const side of ['lnL', 'lnR', 'lnT', 'lnB']) {
        const line = kid(tcPr, side);
        if (line && !line.hasAttribute('w')) line.setAttribute('w', '12700');
      }
    }
  }

  for (const shape of [...all(doc, NS_P, 'sp'), ...all(doc, NS_P, 'cxnSp')]) {
    const spPr = kid(shape, 'spPr');
    const style = kid(shape, 'style');
    const lnRef = kid(style, 'lnRef');
    if (lnRef && (kid(spPr, 'ln', 'noFill') || lnRef.getAttribute('idx') === '0')) lnRef.remove();
    const fillRef = kid(style, 'fillRef');
    if (fillRef?.getAttribute('idx') === '0') fillRef.remove();
    const preset = kid(spPr, 'prstGeom');
    if (preset) drawPreset(preset, kid(spPr, 'xfrm', 'ext'));
    const geometry = kid(spPr, 'custGeom');
    if (geometry) joinOutlines(geometry, kid(spPr, 'xfrm', 'ext'));
    if (shared && shape.localName === 'sp' && !placeholderOf(shape)) kid(shape, 'nvSpPr', 'nvPr')?.setAttribute('userDrawn', '1');
  }

  for (const pic of all(doc, NS_P, 'pic')) {
    const xfrm = kid(pic, 'spPr', 'xfrm');
    if (xfrm && (xfrm.getAttribute('flipH') === '1' || xfrm.getAttribute('flipV') === '1' || num(xfrm, 'rot'))) group(pic, xfrm);
  }
  // The library draws a layout's groups but not its lines.
  if (shared) for (const line of all(doc, NS_P, 'cxnSp')) if (line.parentElement?.localName === 'spTree') group(line, kid(line, 'spPr', 'xfrm'));
}

/** Shapes the library leaves out, as the outline PowerPoint gives them. Corner points, or curves ("C": three points). */
const PRESETS: Record<string, (w: number, h: number, adj: (n: number, dflt: number) => number) => (number | 'C')[][]> = {
  bentConnector2: (w, h) => [[0, 0], [w, 0], [w, h]],
  bentConnector4: (w, h, adj) => {
    const [x, y] = [w * adj(1, 0.5), h * adj(2, 0.5)];
    return [[0, 0], [x, 0], [x, y], [w, y], [w, h]];
  },
  bentConnector5: (w, h, adj) => {
    const [x1, y, x2] = [w * adj(1, 0.5), h * adj(2, 0.5), w * adj(3, 0.5)];
    return [[0, 0], [x1, 0], [x1, y], [x2, y], [x2, h], [w, h]];
  },
  rightBrace: (w, h, adj) => brace(w, h, adj, (x) => x),
  leftBrace: (w, h, adj) => brace(w, h, adj, (x) => w - x),
  rightBracket: (w, h, adj) => bracket(w, h, adj, (x) => x),
  leftBracket: (w, h, adj) => bracket(w, h, adj, (x) => w - x),
};
const ROUND = 0.5523; // how far a curve's handles reach to look like a quarter of a circle

function brace(w: number, h: number, adj: (n: number, dflt: number) => number, x: (x: number) => number): (number | 'C')[][] {
  const m = w / 2;
  const y = h * adj(2, 0.5);
  const r = Math.min(Math.min(w, h) * adj(1, 0.08333), y / 2, (h - y) / 2);
  const k = 1 - ROUND;
  return [
    [x(0), 0],
    ['C', x(m * ROUND), 0, x(m), r * k, x(m), r],
    [x(m), y - r],
    ['C', x(m), y - r * k, x(w - m * ROUND), y, x(w), y],
    ['C', x(w - m * ROUND), y, x(m), y + r * k, x(m), y + r],
    [x(m), h - r],
    ['C', x(m), h - r * k, x(m * ROUND), h, x(0), h],
  ];
}

function bracket(w: number, h: number, adj: (n: number, dflt: number) => number, x: (x: number) => number): (number | 'C')[][] {
  const r = Math.min(Math.min(w, h) * adj(1, 0.08333), h / 2);
  const k = 1 - ROUND;
  return [[x(0), 0], ['C', x(w * ROUND), 0, x(w), r * k, x(w), r], [x(w), h - r], ['C', x(w), h - r * k, x(w * ROUND), h, x(0), h]];
}

function drawPreset(preset: Element, ext: Element | undefined) {
  const draw = PRESETS[preset.getAttribute('prst') ?? ''];
  if (!draw || !ext) return;
  const doc = preset.ownerDocument;
  const [w, h] = [Math.max(1, num(ext, 'cx')), Math.max(1, num(ext, 'cy'))];
  const guides = kids(kid(preset, 'avLst'), 'gd');
  const adj = (n: number, dflt: number) => {
    const value = Number((guides.find((g) => g.getAttribute('name') === `adj${n}`) ?? (n === 1 ? guides.find((g) => g.getAttribute('name') === 'adj') : undefined))?.getAttribute('fmla')?.replace(/^val\s+/, '') ?? NaN);
    return Number.isFinite(value) ? value / 100_000 : dflt;
  };
  const a = (name: string) => doc.createElementNS(NS_A, `a:${name}`);
  const path = a('path');
  path.setAttribute('w', String(w));
  path.setAttribute('h', String(h));
  draw(w, h, adj).forEach((step, i) => {
    const command = a(step[0] === 'C' ? 'cubicBezTo' : i === 0 ? 'moveTo' : 'lnTo');
    const numbers = step.filter((v): v is number => v !== 'C');
    for (let j = 0; j < numbers.length; j += 2) {
      const point = a('pt');
      point.setAttribute('x', String(Math.round(numbers[j])));
      point.setAttribute('y', String(Math.round(numbers[j + 1])));
      command.append(point);
    }
    path.append(command);
  });
  const list = a('pathLst');
  list.append(path);
  const geometry = a('custGeom');
  geometry.append(list);
  preset.replaceWith(geometry);
}

/** Several outlines (a:path) as one, in the first one's units: the library reads only a lone path. */
function joinOutlines(geometry: Element, ext: Element | undefined) {
  const paths = kids(kid(geometry, 'pathLst'), 'path');
  const first = paths[0];
  if (!first) return;
  for (const path of paths) {
    // Without units of its own, an outline is in the shape's.
    if (!num(path, 'w')) path.setAttribute('w', String(num(ext, 'cx') || 1));
    if (!num(path, 'h')) path.setAttribute('h', String(num(ext, 'cy') || 1));
  }
  for (const path of paths.slice(1)) {
    const sx = num(first, 'w') / num(path, 'w');
    const sy = num(first, 'h') / num(path, 'h');
    for (const point of all(path, NS_A, 'pt')) {
      if (sx !== 1) point.setAttribute('x', String(Math.round(num(point, 'x') * sx)));
      if (sy !== 1) point.setAttribute('y', String(Math.round(num(point, 'y') * sy)));
    }
    first.append(...Array.from(path.children));
    path.remove();
  }
}

/** Puts a shape in a group of its own that carries its place, its flips and its turn. */
function group(shape: Element, xfrm: Element | undefined) {
  const off = kid(xfrm, 'off');
  const ext = kid(xfrm, 'ext');
  const [cx, cy] = [num(ext, 'cx'), num(ext, 'cy')];
  // The library takes measures under 20000 inside a group for points, so the inside starts well past that.
  const tiny = (n: number) => n > 0 && n <= 20_000;
  if (!xfrm || !off || !ext || tiny(cx) || tiny(cy)) return;
  const doc = shape.ownerDocument;
  const a = (name: string, attrs: Record<string, string | number>) => {
    const el = doc.createElementNS(NS_A, `a:${name}`);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };
  const START = 1_270_000;
  const isPic = shape.localName === 'pic';
  const outer = a('xfrm', {});
  if (isPic) {
    // The library flips after turning, PowerPoint before: with one flip the turn goes the other way.
    const [flipH, flipV, rot] = [xfrm.getAttribute('flipH') === '1', xfrm.getAttribute('flipV') === '1', num(xfrm, 'rot')];
    if (flipH) outer.setAttribute('flipH', '1');
    if (flipV) outer.setAttribute('flipV', '1');
    if (rot) outer.setAttribute('rot', String(flipH !== flipV ? -rot : rot));
    ['flipH', 'flipV', 'rot'].forEach((n) => xfrm.removeAttribute(n));
  }
  outer.append(a('off', { x: num(off, 'x'), y: num(off, 'y') }), a('ext', { cx, cy }), a('chOff', { x: START, y: START }), a('chExt', { cx, cy }));
  off.setAttribute('x', String(START));
  off.setAttribute('y', String(START));
  const groupPr = doc.createElementNS(NS_P, 'p:grpSpPr');
  groupPr.append(outer);
  const box = doc.createElementNS(NS_P, 'p:grpSp');
  shape.replaceWith(box);
  box.append(groupPr, shape);
}

// --- after drawing --------------------------------------------------------------------------------------------------

/** Puts the texts in and repairs what the page's own styles or the library get wrong on the drawn slides. */
export function tidySlides(slides: HTMLElement[], deck: PreparedDeck) {
  drawTexts(slides, deck.texts, deck.firstNumber);
  slides.forEach((slide, i) => {
    // The page's base styles (height: auto, max-width: 100%) would undo the size each picture is given.
    slide.querySelectorAll('img').forEach((img) => {
      const [w, h] = [img.getAttribute('width'), img.getAttribute('height')];
      img.style.maxWidth = 'none';
      if (w) img.style.width = `${w}px`;
      if (h) img.style.height = `${h}px`;
    });
    // A color fade is turned about the shape's corner instead of its middle.
    slide.querySelectorAll('linearGradient').forEach((g) => {
      const angle = /^rotate\(([-\d.]+)\)$/.exec(g.getAttribute('gradientTransform') ?? '')?.[1];
      if (angle) g.setAttribute('gradientTransform', `rotate(${angle}, 0.5, 0.5)`);
    });
    const shows = deck.shows[i];
    const hide = (selector: string) => slide.querySelectorAll<HTMLElement>(selector).forEach((el) => (el.style.display = 'none'));
    if (shows && !shows.master) hide('.slide-master-wrapper');
    if (shows && !shows.layout) hide('.slide-layout-wrapper');
  });
}
