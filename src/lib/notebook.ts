// A Jupyter notebook (.ipynb, nbformat 4, and 3's worksheets) read into cells to draw: text cells as Markdown, code
// cells with their outputs (text, pictures, HTML tables), error tracebacks without their terminal colors.
import { markdownHtml } from './markdown';

export type NotebookOutput = { kind: 'text'; text: string; error?: boolean } | { kind: 'image'; src: string } | { kind: 'html'; html: string };

export type NotebookCell =
  | { kind: 'markdown'; source: string }
  | { kind: 'code'; source: string; count: number | null; outputs: NotebookOutput[] }
  | { kind: 'raw'; source: string };

export interface Notebook {
  language: string;
  cells: NotebookCell[];
}

type Json = Record<string, unknown>;

/** Notebook text: a string or, as Jupyter saves it, a list of lines. */
const joined = (v: unknown): string => (Array.isArray(v) ? v.map(String).join('') : typeof v === 'string' ? v : '');
// Terminal colors in tracebacks (ESC [ … m).
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const PICTURES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
// nbformat 3 names an output's kinds without their MIME types.
const V3_TYPES: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', svg: 'image/svg+xml', html: 'text/html', text: 'text/plain', markdown: 'text/markdown', latex: 'text/latex' };

/** The richest kind in an output's bundle Courseline can draw: a picture, then HTML or Markdown, then plain text. */
function bundle(data: Json): NotebookOutput | null {
  for (const type of PICTURES) if (data[type]) return { kind: 'image', src: `data:${type};base64,${joined(data[type]).replace(/\s+/g, '')}` };
  if (data['image/svg+xml']) return { kind: 'image', src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(joined(data['image/svg+xml']))}` };
  if (data['text/html']) return { kind: 'html', html: joined(data['text/html']) };
  if (data['text/markdown']) return { kind: 'html', html: markdownHtml(joined(data['text/markdown'])) };
  if (data['text/plain'] != null) return { kind: 'text', text: joined(data['text/plain']) };
  if (data['text/latex']) return { kind: 'text', text: joined(data['text/latex']) };
  return null;
}

function readOutput(o: Json): NotebookOutput | null {
  switch (o.output_type) {
    case 'stream':
      return { kind: 'text', text: joined(o.text), error: (o.name ?? o.stream) === 'stderr' };
    case 'execute_result':
    case 'display_data':
    case 'pyout':
      if (o.data && typeof o.data === 'object') return bundle(o.data as Json);
      // nbformat 3: the kinds sit on the output itself.
      return bundle(Object.fromEntries(Object.entries(V3_TYPES).filter(([k]) => o[k] != null).map(([k, type]) => [type, o[k]])));
    case 'error':
    case 'pyerr': {
      const trace = Array.isArray(o.traceback) && o.traceback.length ? o.traceback.map(String).join('\n') : `${String(o.ename ?? 'Error')}: ${String(o.evalue ?? '')}`;
      return { kind: 'text', text: trace.replace(ANSI, ''), error: true };
    }
    default:
      return null;
  }
}

function readCell(c: Json): NotebookCell {
  const source = joined(c.source ?? c.input);
  if (c.cell_type === 'markdown') return { kind: 'markdown', source };
  // nbformat 3's heading cells.
  if (c.cell_type === 'heading') return { kind: 'markdown', source: `${'#'.repeat(Math.min(Math.max(Number(c.level) || 1, 1), 6))} ${source}` };
  if (c.cell_type === 'code') {
    const count = c.execution_count ?? c.prompt_number;
    return {
      kind: 'code',
      source,
      count: typeof count === 'number' ? count : null,
      outputs: (Array.isArray(c.outputs) ? (c.outputs as Json[]) : []).map(readOutput).filter((x): x is NotebookOutput => x !== null),
    };
  }
  return { kind: 'raw', source };
}

/** A parsed .ipynb as cells. Throws when it is not a notebook. */
export function readNotebook(raw: unknown): Notebook {
  const nb = (raw && typeof raw === 'object' ? raw : {}) as Json;
  const cells = Array.isArray(nb.cells)
    ? (nb.cells as Json[])
    : Array.isArray(nb.worksheets)
      ? (nb.worksheets as Json[]).flatMap((w) => (Array.isArray(w.cells) ? (w.cells as Json[]) : []))
      : null;
  if (!cells) throw new Error('Not a Jupyter notebook');
  const meta = (nb.metadata ?? {}) as { kernelspec?: { language?: string }; language_info?: { name?: string }; language?: string };
  return { language: meta.kernelspec?.language ?? meta.language_info?.name ?? meta.language ?? 'python', cells: cells.map(readCell) };
}
