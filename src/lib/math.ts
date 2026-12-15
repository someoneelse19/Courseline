// Math typed into Canvas content. Canvas shows \(…\) and \[…\] (and $$…$$) with MathJax; Courseline draws them with
// KaTeX, loaded the first time something on screen has any. Canvas's equation editor saves images instead
// (img.equation_image), which need nothing; MathML is kept by the sanitizer and drawn by the browser.
import type { KatexOptions } from 'katex';

export interface Katex {
  renderToString: (tex: string, options?: KatexOptions) => string;
}

export type MathPart = { text: string } | { tex: string; display: boolean };

const DELIMITERS: { open: string; close: string; display: boolean }[] = [
  { open: '$$', close: '$$', display: true },
  { open: '\\[', close: '\\]', display: true },
  { open: '\\(', close: '\\)', display: false },
];

/** Could this HTML hold typed math? A cheap test, so KaTeX loads only when it might be needed. */
export const hasTypedMath = (html: string): boolean => /\\\(|\\\[|\$\$/.test(html);

/** A text cut into plain text and math, in order. An opening delimiter with no closing one stays text. */
export function splitMath(text: string): MathPart[] {
  const parts: MathPart[] = [];
  let rest = text;
  for (;;) {
    let best: { at: number; d: (typeof DELIMITERS)[number] } | null = null;
    for (const d of DELIMITERS) {
      const at = rest.indexOf(d.open);
      if (at !== -1 && (!best || at < best.at)) best = { at, d };
    }
    const end = best ? rest.indexOf(best.d.close, best.at + best.d.open.length) : -1;
    if (!best || end === -1) break;
    const tex = rest.slice(best.at + best.d.open.length, end);
    if (!tex.trim()) {
      // "$$" with nothing in it (a price list): keep it as text and look past it.
      parts.push({ text: rest.slice(0, end + best.d.close.length) });
      rest = rest.slice(end + best.d.close.length);
      continue;
    }
    if (best.at > 0) parts.push({ text: rest.slice(0, best.at) });
    parts.push({ tex, display: best.d.display });
    rest = rest.slice(end + best.d.close.length);
  }
  if (rest) parts.push({ text: rest });
  // Neighbouring text pieces become one.
  return parts.reduce<MathPart[]>((out, p) => {
    const last = out[out.length - 1];
    if (last && 'text' in last && 'text' in p) last.text += p.text;
    else out.push(p);
    return out;
  }, []);
}

// KaTeX's own safe mode: no \href, \url, \includegraphics or \html… commands, and limits on size and macro expansion
// so a hostile formula cannot hang the page. A formula KaTeX cannot read is shown as its source, in red.
const OPTIONS: KatexOptions = { throwOnError: false, trust: false, strict: 'ignore', maxSize: 50, maxExpand: 500, output: 'htmlAndMathml' };

const SKIP = new Set(['CODE', 'PRE', 'KBD', 'SAMP', 'TEXTAREA', 'SCRIPT', 'STYLE']);

/**
 * Draws the typed math in already-sanitized HTML. Parsed into an inert document (nothing runs or loads); only text
 * outside code blocks and existing math is read. KaTeX escapes the formula's text in what it writes.
 */
export function renderTypedMath(html: string, katex: Katex): string {
  if (!hasTypedMath(html)) return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n as Text;
    if (!hasTypedMath(text.data)) continue;
    let skip = false;
    for (let el = text.parentElement; el && el !== doc.body; el = el.parentElement) {
      if (SKIP.has(el.tagName) || el.localName === 'math' || el.classList.contains('katex')) {
        skip = true;
        break;
      }
    }
    if (!skip) nodes.push(text);
  }
  let changed = false;
  for (const node of nodes) {
    const parts = splitMath(node.data);
    if (!parts.some((p) => 'tex' in p)) continue;
    const fragment = doc.createDocumentFragment();
    for (const part of parts) {
      if ('text' in part) {
        fragment.append(doc.createTextNode(part.text));
        continue;
      }
      const holder = doc.createElement('span');
      holder.innerHTML = katex.renderToString(part.tex, { ...OPTIONS, displayMode: part.display });
      fragment.append(...holder.childNodes);
    }
    node.replaceWith(fragment);
    changed = true;
  }
  return changed ? doc.body.innerHTML : html;
}

let loading: Promise<Katex> | null = null;

/** KaTeX and its stylesheet, loaded once. A failed load (offline) is tried again next time. */
export function loadKatex(): Promise<Katex> {
  loading ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    .then(([m]) => m.default)
    .catch((err: unknown) => {
      loading = null;
      throw err;
    });
  return loading;
}
