import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { MAX_ZOOM, MIN_ZOOM } from './zoom';

/** What was under the fingers: an element, how far into it (0 to 1 each way), and where on the screen it has to end up. */
interface Held {
  el: HTMLElement;
  fx: number;
  fy: number;
  x: number;
  y: number;
}

const PAGES = '[data-pdf-page], .docx-wrapper > section, .pptx-preview-slide-wrapper';

/** The zoom a pinch ends at: the old one times how far the fingers moved apart, within `min` and the largest zoom. */
export const pinchedZoom = (from: number, spread: number, min: number) => Math.min(MAX_ZOOM, Math.max(Math.min(min, from), from * spread));

/** The zoom while two fingers are down, or null: only what shows the number listens, so the document is not drawn again. */
export interface LiveZoom {
  get: () => number | null;
  subscribe: (changed: () => void) => () => void;
}

function liveZoom(): LiveZoom & { set: (zoom: number | null) => void } {
  let now: number | null = null;
  const all = new Set<() => void>();
  return {
    get: () => now,
    subscribe: (changed) => {
      all.add(changed);
      return () => void all.delete(changed);
    },
    set: (zoom) => {
      if (zoom === now) return;
      now = zoom;
      all.forEach((changed) => changed());
    },
  };
}

/**
 * Two fingers zoom the document and nothing else: the page's own pinch is turned off over `body`, so the toolbar keeps
 * its size and place. While the fingers move, the document is only stretched (a transform); once they lift it is drawn
 * at the new zoom, with what was between the fingers still there. `min`: the smallest a pinch goes; `ready`: `body` is there.
 * Gives the zoom as it changes under the fingers.
 */
export function usePinchZoom(body: RefObject<HTMLElement | null>, zoom: number, setZoom: (z: number) => void, min = MIN_ZOOM, ready = true): LiveZoom {
  const [live] = useState(liveZoom);
  const held = useRef<Held | null>(null);
  const now = useRef({ zoom, setZoom, min });
  now.current = { zoom, setZoom, min };

  const settle = useCallback(() => {
    const h = held.current;
    held.current = null;
    const frame = h?.el.closest<HTMLElement>('[data-scroll-frame]');
    if (!h || !frame) return;
    const r = h.el.getBoundingClientRect();
    frame.scrollLeft += r.left + h.fx * r.width - h.x;
    frame.scrollTop += r.top + h.fy * r.height - h.y;
  }, []);
  useLayoutEffect(settle, [zoom, settle]);

  useEffect(() => {
    const root = body.current;
    if (!root) return;
    let pinch: { content: HTMLElement; spread: number; x: number; y: number; scale: number; atX: number; atY: number } | null = null;
    const spreadOf = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const middle = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const frame = (e.target as Element).closest<HTMLElement>('[data-scroll-frame]') ?? root.querySelector<HTMLElement>('[data-scroll-frame]') ?? root;
      const content = frame.querySelector<HTMLElement>('[data-zoom-content]') ?? (frame.firstElementChild as HTMLElement | null);
      if (!content) return;
      e.preventDefault();
      const { x, y } = middle(e.touches);
      const r = content.getBoundingClientRect();
      content.style.transformOrigin = `${x - r.left}px ${y - r.top}px`;
      content.style.willChange = 'transform';
      pinch = { content, spread: Math.max(1, spreadOf(e.touches)), x, y, scale: 1, atX: x, atY: y };
    };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const { zoom: from, min: least } = now.current;
      const to = pinchedZoom(from, spreadOf(e.touches) / pinch.spread, least);
      live.set(to);
      pinch.scale = to / from;
      const { x, y } = middle(e.touches);
      pinch.atX = x;
      pinch.atY = y;
      pinch.content.style.transform = `translate(${x - pinch.x}px, ${y - pinch.y}px) scale(${pinch.scale})`;
    };
    const end = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      const { content, scale, atX: x, atY: y } = pinch;
      pinch = null;
      const pages = [...content.querySelectorAll<HTMLElement>(PAGES)];
      const el = pages.find((p) => p.getBoundingClientRect().bottom >= y) ?? content;
      const r = el.getBoundingClientRect();
      held.current = { el, fx: r.width ? (x - r.left) / r.width : 0, fy: r.height ? (y - r.top) / r.height : 0, x, y };
      content.style.transform = content.style.transformOrigin = content.style.willChange = '';
      if (Math.abs(scale - 1) < 0.01) settle();
      else now.current.setZoom(now.current.zoom * scale);
      live.set(null);
    };
    const own = (e: Event) => e.preventDefault(); // Safari's own pinch
    root.addEventListener('touchstart', start, { passive: false });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end);
    root.addEventListener('touchcancel', end);
    root.addEventListener('gesturestart', own);
    return () => {
      live.set(null);
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      root.removeEventListener('touchend', end);
      root.removeEventListener('touchcancel', end);
      root.removeEventListener('gesturestart', own);
    };
  }, [body, settle, ready, live]);
  return live;
}
