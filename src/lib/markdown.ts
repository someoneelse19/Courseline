// Markdown as HTML, for a .md file and a notebook's text cells. The HTML goes to HtmlContent, which sanitizes it.
import { marked } from 'marked';

type Math = { tex: string; display: boolean };

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Math in plain Markdown text swapped for placeholders: $$…$$ (display) first, then $…$ (inline, as Jupyter writes it). */
function protectPlain(text: string, math: Math[]): string {
  const keep = (tex: string, display: boolean) => `@@MATH${math.push({ tex, display }) - 1}@@`;
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => keep(tex, true))
    // Inline: no space just inside the dollars, and no digit after the closing one ("$5 and $10" stays text).
    .replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (_, before: string, tex: string) => before + keep(tex, false));
}

/** Math swapped out of Markdown so Markdown cannot mangle it (x_1 + y_1 is not emphasis); code keeps its dollars. */
function protectMath(text: string, math: Math[]): string {
  const out: string[] = [];
  let plain: string[] = [];
  let fence: string | null = null;
  const flush = () => {
    if (!plain.length) return;
    // Inline code spans keep their dollars too.
    out.push(plain.join('\n').split(/(`[^`\n]*`)/).map((piece, i) => (i % 2 ? piece : protectPlain(piece, math))).join(''));
    plain = [];
  };
  for (const line of text.split('\n')) {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      out.push(line);
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = null;
    } else if (mark) {
      flush();
      fence = mark;
      out.push(line);
    } else plain.push(line);
  }
  flush();
  return out.join('\n');
}

/**
 * Markdown (GitHub's flavor) as HTML. Typed math comes back as $$…$$ and \(…\), which HtmlContent draws with KaTeX.
 */
export function markdownHtml(text: string): string {
  const math: Math[] = [];
  const html = marked.parse(protectMath(text, math), { async: false, gfm: true }) as string;
  return html.replace(/@@MATH(\d+)@@/g, (whole, i: string) => {
    const m = math[Number(i)];
    if (!m) return whole;
    return m.display ? `$$${escapeHtml(m.tex)}$$` : `\\(${escapeHtml(m.tex)}\\)`;
  });
}
