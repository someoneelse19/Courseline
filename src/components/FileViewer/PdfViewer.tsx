import { useEffect, useMemo, useRef, useState } from 'react';
import { Spinner } from '../ui';
import { t } from '../../i18n';
import { pdfjsAssets } from '../../lib/pdfjsAssets';
import { TimeoutError, withTimeout } from './withTimeout';

// PDFs are drawn with PDF.js rather than the browser's PDF plugin (which can silently show a blank
// frame for a downloaded copy). Pages render lazily as they scroll into view.
// The "legacy" build runs on older browsers too. A PDF.js worker that fails to start can leave its
// promises pending forever, so every stage reports progress and the whole thing has a time limit.
type PdfDoc = import('pdfjs-dist').PDFDocumentProxy;
const PDF_TIMEOUT_MS = 60_000;
const WORKER_OPEN_MS = 10_000;

// Once the background worker has failed to answer, don't wait for it again this session.
let pdfWorkerUnresponsive = false;

type PdfState = { status: 'loading'; stage: string } | { status: 'error'; message: string } | { status: 'ready'; pdf: PdfDoc };

export function PdfViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  // Width of a page at 100%: 800px, or less on a narrow screen.
  const baseWidth = useMemo(() => Math.min(800, Math.max(280, window.innerWidth - 96)), []);
  const [state, setState] = useState<PdfState>({ status: 'loading', stage: t('Reading the file…') });

  useEffect(() => {
    let settled = false;
    let doc: PdfDoc | null = null;
    let stage = 'reading the file';
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      setState({ status: 'error', message });
    };
    const step = (label: string, doing: string) => {
      stage = doing;
      if (!settled) setState({ status: 'loading', stage: label });
    };
    const watchdog = setTimeout(() => fail(`timed out while ${stage}`), PDF_TIMEOUT_MS);

    (async () => {
      try {
        const data = new Uint8Array(await (await fetch(fileUrl)).arrayBuffer());
        // Canvas (or the dev proxy) can answer with a login/error page instead of the file.
        if (String.fromCharCode(...data.slice(0, 5)) !== '%PDF-') throw new Error("the download wasn't a PDF (Canvas may have returned an error page)");
        step(t('Loading the PDF viewer…'), 'loading the PDF viewer');
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.min.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
        step(t('Opening the document…'), 'opening the document');
        // PDF.js parses in a background worker. If that never answers (blocked, or a browser/extension
        // quirk), PDF.js waits forever, so after a few seconds redo it on the main thread instead
        // (setting globalThis.pdfjsWorker makes PDF.js use the worker code in-page).
        const openOnMainThread = async () => {
          step(t('Opening the document (compatibility mode)…'), 'opening the document in compatibility mode');
          (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs');
          return pdfjs.getDocument({ data, ...pdfjsAssets() }).promise;
        };
        if (pdfWorkerUnresponsive) {
          doc = await openOnMainThread();
        } else {
          const attempt = pdfjs.getDocument({ data: data.slice(), ...pdfjsAssets() });
          try {
            doc = await withTimeout(attempt.promise, WORKER_OPEN_MS);
          } catch (err) {
            if (!(err instanceof TimeoutError)) throw err;
            console.warn('[file viewer] PDF worker did not respond; opening on the main thread');
            pdfWorkerUnresponsive = true;
            void attempt.destroy();
            doc = await openOnMainThread();
          }
        }
        if (settled) return void doc.loadingTask.destroy();
        settled = true;
        setState({ status: 'ready', pdf: doc });
      } catch (err) {
        console.warn('[file viewer] PDF failed while ' + stage, err);
        fail(err instanceof Error && err.message ? err.message : 'unknown error');
      }
    })();

    return () => {
      settled = true;
      clearTimeout(watchdog);
      void doc?.loadingTask.destroy();
    };
  }, [fileUrl]);

  if (state.status === 'loading') return <Spinner label={state.stage} />;
  if (state.status === 'error') return <p className="p-4 text-sm text-muted">{t("Couldn't render this PDF: {message}.", { message: state.message })}</p>;
  return (
    <div data-scroll-frame className="h-full space-y-3 overflow-auto rounded-lg bg-fill-strong p-3">
      {Array.from({ length: state.pdf.numPages }, (_, i) => (
        <PdfPage key={i} pdf={state.pdf} pageNumber={i + 1} width={Math.round(baseWidth * zoom)} />
      ))}
    </div>
  );
}

// A drawn page holds a full-resolution bitmap (about 13 MB at 800 px wide on a 2x screen), so only pages
// near the view are drawn: a page that scrolls well away is released, and redrawn when it comes back.
// Without this a long PDF read to the end keeps every page in memory, which can blank or crash the tab.
function PdfPage({ pdf, pageNumber, width }: { pdf: PdfDoc; pageNumber: number; width: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.3); // height/width placeholder until the page size is known
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    // The margin only stretches the root's own box, not the scroll area clipping the page, so the root must be that area.
    const io = new IntersectionObserver((entries) => setVisible(entries[entries.length - 1].isIntersecting), {
      root: el.closest('[data-scroll-frame]'),
      rootMargin: '1200px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Re-renders at the new size when `width` (zoom) changes, so text stays sharp instead of being stretched.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!visible || !canvas) return;
    let cancelled = false;
    let task: import('pdfjs-dist').RenderTask | undefined;
    (async () => {
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      const cssScale = width / base.width;
      let pixelScale = Math.min(window.devicePixelRatio || 1, 2);
      // Keep each canvas under ~16 megapixels so high zoom can't exhaust memory.
      const area = base.width * base.height * (cssScale * pixelScale) ** 2;
      if (area > 16e6) pixelScale *= Math.sqrt(16e6 / area);
      const viewport = page.getViewport({ scale: cssScale * pixelScale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise;
    })().catch((err) => {
      if (err?.name !== 'RenderingCancelledException') console.warn('[file viewer] PDF page failed', err);
    });
    return () => {
      cancelled = true;
      task?.cancel();
      // This canvas is being replaced (see its key): drop its bitmap now rather than whenever it is collected.
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [visible, pdf, pageNumber, width]);

  return (
    <div ref={wrapRef} data-pdf-page className="mx-auto bg-white shadow-sm" style={{ width, aspectRatio: `1 / ${ratio}` }}>
      {/* keyed by size and visibility: every draw gets a fresh canvas, so a cancelled render can never collide with the next one */}
      <canvas key={visible ? width : 'off'} ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
