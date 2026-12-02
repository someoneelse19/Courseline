// The text of PowerPoint decks. pptx-preview places each text box well but draws what is inside it poorly: it reads only
// the East Asian font of a run (so nearly every deck loses its fonts, and it squeezes the letters to make up for it),
// knows seven bullet characters, ignores bullet colors, "no bullet", hanging indents, fields such as the slide number,
// tabs and leading spaces. So before the deck is drawn, every text body is read here with everything it inherits
// (presentation, master, layout, shape, paragraph, run) and replaced in the file by a marker; afterwards each marker is
// swapped for the real text, inside the box the library made for it.
import { drawingColor, type OfficeTheme } from './officeChart';
import { withFontFallback } from './officeFonts';
import { isSymbolFont, symbolText } from './symbolFonts';

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const EMU_PER_PT = 12700; // the library draws slides in points, then scales them

export const kids = (el: Element | null | undefined, name: string): Element[] => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
export const kid = (el: Element | null | undefined, ...names: string[]): Element | undefined => names.reduce<Element | undefined>((e, n) => kids(e, n)[0], el ?? undefined);
const pt = (emu: string | null | undefined, dflt: number) => (emu !== null && emu !== undefined && emu !== '' && Number.isFinite(Number(emu)) ? Number(emu) / EMU_PER_PT : dflt);

export interface RunStyle {
  size: number; // points
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  caps: 'all' | 'small' | null;
  /** Above (super) or below (sub) the line, as a fraction of the size. */
  baseline: number;
  spacing: number;
  color: string | undefined;
  highlight: string | undefined;
  font: string;
}

export interface Run {
  text: string;
  style: RunStyle;
  kind: 'text' | 'break' | 'slideNumber';
}

export interface Paragraph {
  runs: Run[];
  /** The style of an empty paragraph, and of the line it takes. */
  end: RunStyle;
  align: string;
  rtl: boolean;
  marginLeft: number;
  indent: number;
  tab: number;
  /** Line spacing: a share of the font's own, or an exact height. */
  line: { share: number } | { points: number };
  before: number;
  after: number;
  bullet: { text: string; color: string | undefined; font: string; size: number } | null;
}

export interface TextBody {
  paragraphs: Paragraph[];
  wrap: boolean;
  anchor: 't' | 'ctr' | 'b';
  /** Set for a table cell: its column widths in points, so the table can be laid out the way PowerPoint does. */
  columns?: number[];
}

/** What the text of a part draws on: its colors and the styles it inherits. */
export interface TextContext {
  theme: OfficeTheme;
  colorMap: Record<string, string>;
  /** The styles a text body starts from (a:lvl1pPr… holders), weakest first. */
  styles: Element[];
  /** The matching placeholders' bodyPr, weakest first. */
  bodyPrs: Element[];
  /** The shape's style reference (p:style/a:fontRef), for text without a color of its own. */
  fontRef?: Element;
  /** Table text takes its color and weight from the table's style, which the library has resolved by drawing time. */
  inTable?: boolean;
}

/** A color holder's color, through the master's color map (bg1 -> lt1...). */
export function colorIn(holder: Element | undefined, ctx: Pick<TextContext, 'theme' | 'colorMap'>): string | undefined {
  const el = Array.from(holder?.children ?? []).find((c) => c.localName.endsWith('Clr'));
  if (!el) return undefined;
  const mapped = el.localName === 'schemeClr' ? ctx.colorMap[el.getAttribute('val') ?? ''] : undefined;
  if (!mapped) return drawingColor(el, ctx.theme);
  const copy = el.cloneNode(true) as Element;
  copy.setAttribute('val', mapped);
  return drawingColor(copy, ctx.theme);
}

function fillColor(props: Element | undefined, ctx: TextContext): string | undefined {
  const fill = Array.from(props?.children ?? []).find((c) => /^(solidFill|gradFill|noFill|pattFill|blipFill)$/.test(c.localName));
  if (!fill) return undefined;
  if (fill.localName === 'solidFill') return colorIn(fill, ctx);
  if (fill.localName === 'gradFill') return colorIn(kid(fill, 'gsLst', 'gs'), ctx);
  if (fill.localName === 'noFill') return 'transparent';
  return undefined;
}

/** The strongest (last) of these that says something. */
function last<T>(els: (Element | undefined)[], read: (el: Element) => T | null | undefined): T | undefined {
  for (let i = els.length - 1; i >= 0; i--) {
    const el = els[i];
    const v = el ? read(el) : undefined;
    if (v !== null && v !== undefined) return v;
  }
  return undefined;
}
const attr = (els: (Element | undefined)[], name: string) => last(els, (e) => e.getAttribute(name));

function fontName(typeface: string | undefined, theme: OfficeTheme): string {
  if (!typeface) return theme.minorFont;
  if (typeface.startsWith('+mj')) return theme.majorFont;
  if (typeface.startsWith('+mn')) return theme.minorFont;
  return typeface;
}

function runStyle(chain: (Element | undefined)[], ctx: TextContext, scale: number): RunStyle {
  const isOn = (name: string) => /^(1|true)$/.test(attr(chain, name) ?? '');
  const link = last(chain, (e) => kid(e, 'hlinkClick'));
  const own = fillColor(chain[chain.length - 1], ctx);
  // A shape's font reference outranks the deck's defaults, but not what the shape's own text says.
  const defaults = ctx.styles.length ? ctx.styles.length - 1 : 0;
  const inherited = last(chain.slice(ctx.fontRef ? defaults : 0), (e) => fillColor(e, ctx)) ?? colorIn(ctx.fontRef, ctx) ?? last(chain, (e) => fillColor(e, ctx));
  const fontRefName = ctx.fontRef?.getAttribute('idx');
  const typeface =
    last(chain, (e) => kid(e, 'sym')?.getAttribute('typeface')?.replace(/^(?!(Symbol|Wingdings|Webdings)).*$/i, '') || kid(e, 'latin')?.getAttribute('typeface') || undefined) ??
    (fontRefName === 'major' ? '+mj-lt' : '+mn-lt');
  const strike = attr(chain, 'strike');
  const underline = attr(chain, 'u');
  const cap = attr(chain, 'cap');
  const highlight = last(chain, (e) => kid(e, 'highlight'));
  return {
    size: (Number(attr(chain, 'sz') ?? 1800) / 100) * scale,
    bold: isOn('b'),
    italic: isOn('i'),
    underline: (!!underline && underline !== 'none') || !!link,
    strike: !!strike && strike !== 'noStrike',
    caps: cap === 'all' || cap === 'small' ? cap : null,
    baseline: Number(attr(chain, 'baseline') ?? 0) / 100_000 || 0,
    spacing: Number(attr(chain, 'spc') ?? 0) / 100 || 0,
    color: own ?? (link ? `#${ctx.theme.colors.hlink}` : ctx.inTable ? last(chain.slice(defaults), (e) => fillColor(e, ctx)) : inherited),
    highlight: highlight && colorIn(highlight, ctx),
    font: fontName(typeface, ctx.theme),
  };
}

function roman(n: number): string {
  const steps: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [v, s] of steps) for (; n >= v; n -= v) out += s;
  return out;
}

/** PowerPoint's automatic numbers: "arabicPeriod" -> "1.", "alphaLcParenBoth" -> "(a)"... */
export function autoNumber(type: string, n: number): string {
  const letters = (i: number) => String.fromCharCode(97 + ((i - 1) % 26)).repeat(Math.ceil(i / 26));
  let s = type.startsWith('alpha') ? letters(n) : type.startsWith('roman') ? roman(n) : String(n);
  if (/^(alpha|roman)Uc/.test(type)) s = s.toUpperCase();
  if (type.endsWith('ParenBoth')) return `(${s})`;
  if (type.endsWith('ParenR')) return `${s})`;
  if (type.endsWith('Plain') || type.endsWith('Minus')) return type.endsWith('Minus') ? `${s}-` : s;
  return `${s}.`;
}

const BULLETS = /^(buNone|buChar|buAutoNum|buBlip)$/;

export function readTextBody(txBody: Element, ctx: TextContext): TextBody {
  const bodyPr = kid(txBody, 'bodyPr');
  const bodyPrs = [...ctx.bodyPrs, bodyPr];
  const autofit = kid(bodyPr, 'normAutofit');
  const scale = autofit?.hasAttribute('fontScale') ? parsePercent(autofit.getAttribute('fontScale')!) : 1;
  const lessLine = autofit?.hasAttribute('lnSpcReduction') ? parsePercent(autofit.getAttribute('lnSpcReduction')!) : 0;
  const ownStyles = kid(txBody, 'lstStyle');
  const holders = ownStyles ? [...ctx.styles, ownStyles] : ctx.styles;
  const counters: { type: string; n: number }[] = [];

  const paragraphs = kids(txBody, 'p').map((p): Paragraph => {
    const pPr = kid(p, 'pPr');
    const level = Math.min(8, Math.max(0, Number(pPr?.getAttribute('lvl') ?? 0) || 0));
    // One entry per place that can set something, weakest first; the same places for paragraphs and for runs.
    const levels = holders.map((h) => kid(h, `lvl${level + 1}pPr`) ?? kid(h, 'defPPr'));
    const pChain = [...levels, pPr];
    const rBase = levels.map((l) => kid(l, 'defRPr'));
    const styleOf = (rPr: Element | undefined) => runStyle([...rBase, rPr], ctx, scale);

    const runs: Run[] = [];
    const read = (node: Element) => {
      for (const el of Array.from(node.children)) {
        if (el.localName === 'r') {
          const style = styleOf(kid(el, 'rPr'));
          const text = kid(el, 't')?.textContent ?? '';
          // A vertical tab is PowerPoint's line break inside a run.
          text.split(/\u000b|_x000B_/).forEach((part, i) => {
            if (i > 0) runs.push({ kind: 'break', text: '', style });
            if (part) runs.push({ kind: 'text', text: part, style });
          });
        } else if (el.localName === 'br') runs.push({ kind: 'break', text: '', style: styleOf(kid(el, 'rPr')) });
        else if (el.localName === 'fld') runs.push({ kind: el.getAttribute('type') === 'slidenum' ? 'slideNumber' : 'text', text: kid(el, 't')?.textContent ?? '', style: styleOf(kid(el, 'rPr')) });
        else if (el.localName === 'm') {
          // An equation: its symbols in a row, rather than nothing.
          const text = Array.from(el.getElementsByTagNameNS('*', 't'), (t) => t.textContent ?? '').join('');
          if (text) runs.push({ kind: 'text', text, style: { ...styleOf(undefined), italic: true } });
        } else if (el.localName === 'AlternateContent') {
          const choice = kid(el, 'Choice');
          if (choice) read(choice);
        }
      }
    };
    read(p);
    const end = styleOf(kid(p, 'endParaRPr'));
    const first = runs[0]?.style ?? end;

    const spacing = (name: string): number => {
      const el = last(pChain, (e) => kid(e, name));
      const points = kid(el, 'spcPts')?.getAttribute('val');
      if (points) return (Number(points) / 100) * 1;
      const share = kid(el, 'spcPct')?.getAttribute('val');
      return share ? parsePercent(share) * first.size * 1.2 : 0;
    };
    const lnSpc = last(pChain, (e) => kid(e, 'lnSpc'));
    const exact = kid(lnSpc, 'spcPts')?.getAttribute('val');
    const share = kid(lnSpc, 'spcPct')?.getAttribute('val');

    let bullet: Paragraph['bullet'] = null;
    const bu = last(pChain, (e) => Array.from(e.children).find((c) => BULLETS.test(c.localName)));
    const empty = !runs.some((r) => r.kind !== 'break');
    if (bu?.localName === 'buAutoNum' && !empty) {
      const type = bu.getAttribute('type') ?? 'arabicPeriod';
      counters.length = Math.min(counters.length, level + 1);
      const counter = counters[level];
      const n = counter?.type === type ? counter.n + 1 : Number(bu.getAttribute('startAt') ?? 1) || 1;
      counters[level] = { type, n };
      bullet = { text: autoNumber(type, n), color: first.color, font: first.font, size: first.size };
    } else if (!empty) {
      counters.length = Math.min(counters.length, level); // anything else ends the numbering at this level
      if (bu?.localName === 'buChar') bullet = { text: bu.getAttribute('char') ?? '•', color: first.color, font: first.font, size: first.size };
      else if (bu?.localName === 'buBlip') bullet = { text: '•', color: first.color, font: first.font, size: first.size };
    }
    if (bullet) {
      const font = last(pChain, (e) => kid(e, 'buFont') ?? kid(e, 'buFontTx'));
      if (font?.localName === 'buFont') bullet.font = fontName(font.getAttribute('typeface') ?? undefined, ctx.theme);
      const color = last(pChain, (e) => kid(e, 'buClr') ?? kid(e, 'buClrTx'));
      if (color?.localName === 'buClr') bullet.color = colorIn(color, ctx) ?? bullet.color;
      const size = last(pChain, (e) => kid(e, 'buSzPct') ?? kid(e, 'buSzPts') ?? kid(e, 'buSzTx'));
      if (size?.localName === 'buSzPct') bullet.size *= parsePercent(size.getAttribute('val') ?? '100000');
      else if (size?.localName === 'buSzPts') bullet.size = Number(size.getAttribute('val')) / 100 || bullet.size;
      bullet.text = symbolText(bullet.text, bullet.font);
    }

    return {
      runs,
      end,
      align: attr(pChain, 'algn') ?? 'l',
      rtl: /^(1|true)$/.test(attr(pChain, 'rtl') ?? ''),
      marginLeft: pt(attr(pChain, 'marL'), 0),
      indent: pt(attr(pChain, 'indent'), 0),
      tab: pt(attr(pChain, 'defTabSz'), 72) || 72,
      line: exact ? { points: (Number(exact) / 100) * scale } : { share: Math.max(0.1, (share ? parsePercent(share) : 1) - lessLine) },
      before: spacing('spcBef') * scale,
      after: spacing('spcAft') * scale,
      bullet,
    };
  });

  const anchor = attr(bodyPrs, 'anchor');
  return { paragraphs, wrap: attr(bodyPrs, 'wrap') !== 'none', anchor: anchor === 'ctr' || anchor === 'b' ? anchor : 't' };
}

/** "90000" (thousandths of a percent) or "90%". */
function parsePercent(s: string): number {
  const n = s.endsWith('%') ? Number(s.slice(0, -1)) / 100 : Number(s) / 100_000;
  return Number.isFinite(n) ? n : 1;
}

// --- markers --------------------------------------------------------------------------------------------------------

/** At the end: the library may have put a bullet of its own in front. */
const MARKER = /courseline-text-(\d+)$/;

/** Puts a marker in place of a text body's paragraphs; its box settings and list styles stay for the library. */
export function markText(txBody: Element, key: number) {
  const doc = txBody.ownerDocument;
  kids(txBody, 'p').forEach((p) => p.remove());
  const make = (name: string) => doc.createElementNS(NS_A, `a:${name}`);
  const t = make('t');
  t.textContent = `courseline-text-${key}`;
  const r = make('r');
  r.append(t);
  const p = make('p');
  p.append(r);
  txBody.append(p);
}

// --- drawing --------------------------------------------------------------------------------------------------------

const cssFont = (name: string) => withFontFallback(`"${name.replace(/["\\]/g, '')}"`);

const lineHeights = new Map<string, number>();
/** Single spacing, as a share of the font's size: PowerPoint's is 1.2, or the font's own height where that is more. */
function naturalLine(font: string): number {
  const known = lineHeights.get(font);
  if (known) return known;
  let share = 1.2;
  try {
    const context = document.createElement('canvas').getContext('2d');
    if (context) {
      context.font = `100px ${font}`;
      const m = context.measureText('Ag');
      const measured = (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100;
      if (measured > share && measured < 2.5) share = measured;
    }
  } catch {
    // no canvas: the usual height
  }
  lineHeights.set(font, share);
  return share;
}

const ALIGN: Record<string, string> = { l: 'left', ctr: 'center', r: 'right', just: 'justify', justLow: 'justify', dist: 'justify', thaiDist: 'justify' };

function styleSpan(span: HTMLElement, style: RunStyle, line: Paragraph['line']) {
  const font = isSymbolFont(style.font) ? cssFont('Arial') : cssFont(style.font);
  const css = span.style;
  const size = style.baseline ? style.size * 0.66 : style.size;
  css.fontFamily = font;
  css.fontSize = `${size}px`;
  css.fontWeight = style.bold ? 'bold' : 'normal';
  css.fontStyle = style.italic ? 'italic' : 'normal';
  css.lineHeight = 'points' in line ? `${line.points}px` : String(naturalLine(font) * line.share);
  if (style.color) css.color = style.color;
  if (style.highlight) css.backgroundColor = style.highlight;
  const lines = [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean).join(' ');
  if (lines) css.textDecoration = lines;
  if (style.caps === 'all') css.textTransform = 'uppercase';
  else if (style.caps === 'small') css.fontVariant = 'small-caps';
  if (style.spacing) css.letterSpacing = `${style.spacing}px`;
  if (style.baseline) {
    css.verticalAlign = `${style.baseline * style.size}px`;
    css.lineHeight = '0';
  }
}

export function drawParagraph(p: Paragraph, position: { first: boolean; last: boolean; wrap: boolean; slide: number }): HTMLElement {
  const el = document.createElement('p');
  const css = el.style;
  css.margin = '0';
  css.padding = `${position.first ? 0 : p.before}px 0 ${position.last ? 0 : p.after}px ${p.rtl ? 0 : p.marginLeft}px`;
  if (p.rtl) {
    css.paddingRight = `${p.marginLeft}px`;
    el.dir = 'rtl';
  }
  css.textAlign = p.align === 'l' && p.rtl ? 'right' : (ALIGN[p.align] ?? 'left');
  if (p.align === 'dist') css.textAlignLast = 'justify';
  css.textIndent = `${p.indent}px`;
  css.whiteSpace = position.wrap ? 'pre-wrap' : 'pre';
  css.overflowWrap = 'break-word';
  css.tabSize = `${p.tab}px`;
  css.lineHeight = '0'; // each run brings its own, so a line is as tall as the tallest text on it
  css.letterSpacing = 'normal';
  if (!position.wrap) {
    css.width = 'max-content';
    css.alignSelf = p.align === 'ctr' ? 'center' : p.align === 'r' ? 'flex-end' : 'flex-start';
  }

  if (p.bullet) {
    const style = p.runs.find((r) => r.kind !== 'break')?.style ?? p.end;
    const span = document.createElement('span');
    styleSpan(span, { ...style, underline: false, strike: false, highlight: undefined, baseline: 0, spacing: 0, caps: null, size: p.bullet.size, color: p.bullet.color, font: p.bullet.font }, p.line);
    span.style.display = 'inline-block';
    span.style.textIndent = '0';
    span.style.textAlign = 'left';
    if (p.indent < 0) span.style.minWidth = `${-p.indent}px`;
    else span.style.paddingRight = '0.4em';
    span.textContent = p.bullet.text;
    el.append(span);
  }
  if (!p.runs.length || p.runs[p.runs.length - 1].kind === 'break') {
    // The empty line is as tall as its text would be.
    const span = document.createElement('span');
    styleSpan(span, p.runs.length ? p.runs[p.runs.length - 1].style : p.end, p.line);
    span.textContent = '\u200b';
    drawRuns(el, p, position.slide);
    el.append(span);
  } else drawRuns(el, p, position.slide);
  return el;
}

function drawRuns(el: HTMLElement, p: Paragraph, slide: number) {
  for (const run of p.runs) {
    const span = document.createElement('span');
    styleSpan(span, run.style, p.line);
    if (run.kind === 'break') span.append(document.createElement('br'));
    else span.textContent = run.kind === 'slideNumber' ? String(slide) : symbolText(run.text, run.style.font);
    el.append(span);
  }
}

/** Lays a table out as PowerPoint does: columns exactly as wide as the file says, whatever is in them. */
function layOutTable(table: HTMLTableElement, columns: number[]) {
  if (table.querySelector('colgroup')) return;
  const group = document.createElement('colgroup');
  for (const width of columns) {
    const col = document.createElement('col');
    col.style.width = `${width}px`;
    group.append(col);
  }
  table.prepend(group);
  table.style.tableLayout = 'fixed';
  table.style.width = `${columns.reduce((a, b) => a + b, 0)}px`;
  table.querySelectorAll('td').forEach((td) => (td.style.width = ''));
}

/** Swaps every marker on the drawn slides for its text. `firstNumber`: the number of the deck's first slide. */
export function drawTexts(slides: HTMLElement[], texts: Map<number, TextBody>, firstNumber = 1): number {
  let drawn = 0;
  slides.forEach((slide, i) => {
    slide.querySelectorAll<HTMLElement>('.text-wrapper').forEach((box) => {
      const key = MARKER.exec(box.textContent?.trim() ?? '')?.[1];
      const body = key === undefined ? undefined : texts.get(Number(key));
      if (!body) return;
      // What the library resolved for the marker: a table style's color and weight.
      const marker = Array.from(box.querySelectorAll('span')).pop();
      const cell = box.closest('td');
      const n = body.paragraphs.length;
      const drawnParagraphs = body.paragraphs.map((p, k) => drawParagraph(p, { first: k === 0, last: k === n - 1, wrap: body.wrap, slide: firstNumber + i }));
      if (cell && marker) {
        drawnParagraphs.forEach((el) => {
          el.style.color = marker.style.color;
          if (marker.style.fontWeight === 'bold') el.querySelectorAll('span').forEach((s) => (s.style.fontWeight = 'bold'));
        });
      }
      box.replaceChildren(...drawnParagraphs);
      if (!body.wrap && !cell) {
        box.style.display = 'flex';
        box.style.flexDirection = 'column';
      }
      if (cell) {
        cell.style.verticalAlign = { t: 'top', ctr: 'middle', b: 'bottom' }[body.anchor];
        box.style.height = 'auto';
        const table = cell.closest('table');
        if (table && body.columns?.length) layOutTable(table, body.columns);
      }
      drawn++;
    });
  });
  return drawn;
}
