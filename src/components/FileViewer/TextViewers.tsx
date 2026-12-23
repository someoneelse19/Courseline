import { useMemo } from 'react';
import { HtmlContent } from '../HtmlContent';
import { ErrorMessage, Spinner } from '../ui';
import { markdownHtml } from '../../lib/markdown';
import { readNotebook, type NotebookCell, type NotebookOutput } from '../../lib/notebook';
import { t } from '../../i18n';
import { useFileText } from './useFileText';

// Previews read as text: a plain text file (.txt, .log), a Markdown file drawn as a page (.md), and a Jupyter
// notebook (.ipynb) drawn cell by cell. Zoom scales the text. Markdown and notebook HTML goes through HtmlContent.

const scroll = 'h-full overflow-auto rounded-lg bg-fill';

export function TextViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  const { text, error } = useFileText(fileUrl);
  if (error) return <ErrorMessage error={error} />;
  if (text == null) return <Spinner />;
  return (
    <div data-scroll-frame className={scroll}>
      <pre className="whitespace-pre-wrap break-words p-4 font-mono text-label" style={{ fontSize: Math.round(14 * zoom) }}>
        {text}
      </pre>
    </div>
  );
}

export function MarkdownViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  const { text, error } = useFileText(fileUrl);
  const html = useMemo(() => (text == null ? '' : markdownHtml(text)), [text]);
  if (error) return <ErrorMessage error={error} />;
  if (text == null) return <Spinner />;
  return (
    <div data-scroll-frame className={scroll}>
      <div className="mx-auto max-w-3xl px-6 py-5 text-sm" style={{ zoom }}>
        <HtmlContent html={html} />
      </div>
    </div>
  );
}

export function NotebookViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  const { text, error } = useFileText(fileUrl);
  const notebook = useMemo(() => {
    if (text == null) return null;
    try {
      return readNotebook(JSON.parse(text));
    } catch {
      return 'unreadable' as const;
    }
  }, [text]);
  if (error) return <ErrorMessage error={error} />;
  if (!notebook) return <Spinner />;
  if (notebook === 'unreadable') return <p className="p-6 text-center text-sm text-muted">{t('This notebook could not be read. Download it to open it in Jupyter.')}</p>;
  return (
    <div data-scroll-frame className={scroll}>
      <div className="mx-auto max-w-4xl space-y-3 px-4 py-5 text-sm" style={{ zoom }}>
        {notebook.cells.length === 0 && <p className="text-muted">{t('This notebook is empty.')}</p>}
        {notebook.cells.map((cell, i) => (
          <Cell key={i} cell={cell} />
        ))}
      </div>
    </div>
  );
}

/** "[3]:" in the margin, as Jupyter shows a code cell's run number ("[ ]" if never run). */
function Prompt({ count, output = false }: { count?: number | null; output?: boolean }) {
  return (
    <span className="w-12 shrink-0 select-none pt-2 text-right font-mono text-xs text-faint" aria-hidden="true">
      {output ? '' : `[${count ?? ' '}]:`}
    </span>
  );
}

function Cell({ cell }: { cell: NotebookCell }) {
  if (cell.kind === 'markdown')
    return (
      <div className="flex gap-2">
        <Prompt output />
        <div className="min-w-0 flex-1 rounded-md bg-surface px-3 py-2">
          <HtmlContent html={markdownHtml(cell.source)} />
        </div>
      </div>
    );
  if (cell.kind === 'raw')
    return (
      <div className="flex gap-2">
        <Prompt output />
        <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-xs text-muted">{cell.source}</pre>
      </div>
    );
  return (
    <div className="space-y-1.5">
      <div className="flex gap-2">
        <Prompt count={cell.count} />
        <pre className="min-w-0 flex-1 overflow-x-auto rounded-md border border-separator bg-surface px-3 py-2 font-mono text-xs text-label">{cell.source}</pre>
      </div>
      {cell.outputs.map((o, i) => (
        <div key={i} className="flex gap-2">
          <Prompt output />
          <div className="min-w-0 flex-1 overflow-x-auto">
            <Output output={o} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Output({ output: o }: { output: NotebookOutput }) {
  if (o.kind === 'image') return <img src={o.src} alt={t('Cell output')} className="h-auto max-w-full rounded-sm bg-white" />;
  if (o.kind === 'html') return <HtmlContent html={o.html} />;
  return (
    <pre className={`whitespace-pre-wrap break-words px-3 py-1 font-mono text-xs ${o.error ? 'rounded-md bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200' : 'text-label'}`}>
      {o.text}
    </pre>
  );
}
