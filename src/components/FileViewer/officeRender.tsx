// What the Word, Excel and PowerPoint viewers share. All client-side; the file never leaves the browser.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Spinner } from '../ui';
import { t } from '../../i18n';
import { TimeoutError, withTimeout } from './withTimeout';

export const OFFICE_TIMEOUT_MS = 30_000;

/**
 * Loads the local copy of the file, then lets `draw` render it into a fresh element. Rendering into a
 * per-run child (instead of the shared container) means a superseded run, such as React's dev
 * double-mount, can never leave a second copy of the document behind.
 */
export function useOfficeRender(fileUrl: string, draw: (bytes: ArrayBuffer, host: HTMLElement) => Promise<(() => void) | void>) {
  const ref = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<{ state: 'loading' } | { state: 'ready' } | { state: 'error'; message: string }>({ state: 'loading' });

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | void;
    const container = ref.current;
    const host = document.createElement('div');
    container?.appendChild(host);
    setStatus({ state: 'loading' });

    (async () => {
      try {
        const bytes = await (await fetch(fileUrl)).arrayBuffer();
        if (cancelled) return;
        dispose = await withTimeout(draw(bytes, host), OFFICE_TIMEOUT_MS);
        if (cancelled) return dispose?.();
        setStatus({ state: 'ready' });
      } catch (err) {
        console.warn('[file viewer] Office preview failed', err);
        if (cancelled) return;
        setStatus({
          state: 'error',
          message: err instanceof TimeoutError ? 'it took too long to render' : err instanceof Error && err.message ? err.message : 'unknown error',
        });
      }
    })();

    return () => {
      cancelled = true;
      dispose?.();
      host.remove();
    };
  }, [fileUrl]);

  // At 100% a page is as wide as the screen when the screen is narrower than it, as a PDF's is.
  const [fit, setFit] = useState(1);
  const natural = useRef(0);
  const ready = status.state === 'ready';
  useLayoutEffect(() => {
    const el = ref.current;
    if (!ready || !el) return;
    natural.current = 0;
    const measure = () => {
      if (!natural.current) {
        const page = el.querySelector<HTMLElement>('.docx-wrapper > section, .pptx-preview-slide-wrapper');
        const zoomed = Number(el.style.getPropertyValue('--z')) || 1;
        natural.current = page ? page.getBoundingClientRect().width / zoomed : 0;
      }
      if (natural.current) setFit(Math.min(1, Math.max(0.1, (el.clientWidth - 16) / natural.current)));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const size = new ResizeObserver(measure);
    size.observe(el);
    return () => size.disconnect();
  }, [ready, fileUrl]);

  return { ref, status, fit };
}

export function OfficeStatus({ status, what }: { status: { state: string; message?: string }; what: string }) {
  if (status.state === 'loading') return <Spinner label={t('Rendering {what}…', { what: t(what) })} />;
  if (status.state === 'error') return <p className="p-4 text-sm text-muted">{t("Couldn't render this file ({what}): {message}.", { what: t(what), message: status.message ?? '' })}</p>;
  return null;
}

export const frameBase = 'overflow-auto rounded-lg border border-separator';
export const officeFrame = `${frameBase} h-full bg-fill-strong p-3 max-md:p-2 max-md:[&_.docx-wrapper]:p-0! max-md:[&_.docx-wrapper]:bg-transparent! max-md:[&_.docx-wrapper>section:last-child]:mb-0! [&>div]:[zoom:var(--z)]`;
export const zoomVar = (zoom: number) => ({ ['--z' as string]: zoom }) as React.CSSProperties;
