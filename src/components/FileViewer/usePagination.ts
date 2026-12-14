import { useCallback, useEffect, useState } from 'react';
import type { FileCategory } from './fileTypes';

// Which elements are "pages" in each paged preview, and what to call them.
const PAGE_SELECTOR: Partial<Record<FileCategory, { selector: string; label: string }>> = {
  pdf: { selector: '[data-pdf-page]', label: 'Page' },
  docx: { selector: '.docx-wrapper > section', label: 'Page' },
  pptx: { selector: '.pptx-preview-slide-wrapper', label: 'Slide' },
};

/** Index of the page with the most height inside `box`. */
function mostVisible(pages: HTMLElement[], box: DOMRect): number {
  let best = 0;
  let bestOverlap = -Infinity;
  pages.forEach((p, i) => {
    const r = p.getBoundingClientRect();
    const overlap = Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
    if (overlap > bestOverlap + 0.5) {
      bestOverlap = overlap;
      best = i;
    }
  });
  return best;
}

/** Current page = the one most visible in the scroll area; goTo scrolls a page to the top. Re-measures on scroll, zoom, resize and new content. */
export function usePagination(bodyRef: React.RefObject<HTMLElement>, category: FileCategory, zoom: number, ready: boolean) {
  const spec = PAGE_SELECTOR[category];
  const [info, setInfo] = useState({ current: 1, total: 0 });
  const frameOf = () => bodyRef.current?.querySelector<HTMLElement>('[data-scroll-frame]') ?? null;

  const measure = useCallback(() => {
    const frame = frameOf();
    if (!spec || !frame) return setInfo((i) => (i.total === 0 ? i : { current: 1, total: 0 }));
    const pages = Array.from(frame.querySelectorAll<HTMLElement>(spec.selector));
    const best = mostVisible(pages, frame.getBoundingClientRect());
    setInfo((i) => (i.current === best + 1 && i.total === pages.length ? i : { current: best + 1, total: pages.length }));
  }, [spec]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body || !spec || !ready) return;
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    body.addEventListener('scroll', schedule, true); // scroll doesn't bubble: capture it from the frame inside
    const mo = new MutationObserver(schedule); // documents render asynchronously
    mo.observe(body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(raf);
      body.removeEventListener('scroll', schedule, true);
      mo.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [bodyRef, spec, ready, measure]);

  useEffect(() => {
    const raf = requestAnimationFrame(measure); // zoom changes the layout without any DOM change
    return () => cancelAnimationFrame(raf);
  }, [zoom, measure]);

  /** Which page is being read and where the middle of the view sits within it: survives a size change (zoom is about the center). */
  const anchor = useCallback((): { index: number; frac: number } | null => {
    const frame = frameOf();
    if (!spec || !frame) return null;
    const pages = Array.from(frame.querySelectorAll<HTMLElement>(spec.selector));
    if (pages.length === 0) return null;
    const box = frame.getBoundingClientRect();
    const best = mostVisible(pages, box);
    const r = pages[best].getBoundingClientRect();
    return { index: best, frac: r.height > 0 ? (box.top + box.height / 2 - r.top) / r.height : 0 };
  }, [spec]);

  const restore = useCallback(
    (a: { index: number; frac: number }) => {
      const frame = frameOf();
      const el = frame && spec ? frame.querySelectorAll<HTMLElement>(spec.selector)[a.index] : null;
      if (!frame || !el) return;
      const r = el.getBoundingClientRect();
      const box = frame.getBoundingClientRect();
      frame.scrollTop += r.top + a.frac * r.height - (box.top + box.height / 2);
    },
    [spec],
  );

  const goTo = useCallback(
    (n: number) => {
      const frame = frameOf();
      if (!frame || !spec) return;
      const el = frame.querySelectorAll<HTMLElement>(spec.selector)[n - 1];
      if (el) frame.scrollTo({ top: frame.scrollTop + el.getBoundingClientRect().top - frame.getBoundingClientRect().top });
    },
    [spec],
  );

  return { ...info, label: spec?.label ?? '', paged: !!spec, goTo, anchor, restore };
}
