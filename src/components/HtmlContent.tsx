import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { useAuth } from '../context/AuthContext';
import { useFileViewer } from '../context/FileViewerContext';
import { EMBEDS, type Embed } from '../lib/csp';
import { canvasLink, canvasLinkRoute, fileLinkName, PAGES_TAB_STATE } from '../lib/html';
import { hasTypedMath, loadKatex, renderTypedMath, type Katex } from '../lib/math';
import { t } from '../i18n';

// Canvas gives us HTML written by instructors (assignment descriptions, submission
// bodies). We render it, but ONLY after DOMPurify strips scripts, event handlers,
// iframes, javascript: URLs, etc. This matters: a script on this page can act in Canvas as
// the student (and, on a local run, read the token). Don't bypass this component with dangerouslySetInnerHTML.
// The iframes kept are embeds from known hosts (EMBEDS in lib/csp.ts, which also limits frame-src to them): a
// cross-origin frame cannot read this page or its storage, and it is sandboxed besides. Any other embed becomes a link
// to it, so the student still sees that something is there and can open it.

/** Which kind of allowed embed this iframe address is (https, a known host and path), or null if it is not one. */
export function embedKind(src: string | null): Embed['kind'] | null {
  if (!src) return null;
  try {
    const u = new URL(src);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    const embed = EMBEDS[u.origin];
    return embed?.path.test(u.pathname) ? embed.kind : null;
  } catch {
    return null;
  }
}

/**
 * Before sanitizing: an embedded page from a known host gets an "open in a new tab" link under it (in case it refuses
 * to load inside another site), and any other web embed is replaced by a link to it. Parsed into an inert document: no
 * script runs and nothing loads.
 */
function rewriteFrames(html: string, absolute: (value: string) => string): string {
  if (!/<iframe/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const frame of doc.querySelectorAll('iframe')) {
    const kind = embedKind(frame.getAttribute('src'));
    if (kind === 'video') continue;
    const href = absolute(frame.getAttribute('src') ?? '');
    let host: string;
    try {
      const u = new URL(href);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error();
      host = u.host;
    } catch {
      continue; // no web address (srcdoc, javascript:…): the sanitizer removes it
    }
    const link = doc.createElement('a');
    link.setAttribute('href', href);
    if (kind === 'page') {
      link.className = 'canvas-embed-open';
      link.textContent = t('Open in a new tab');
      frame.after(link);
    } else {
      link.className = 'canvas-embed';
      link.textContent = frame.getAttribute('title')?.trim() || t('Embedded content from {host}', { host });
      frame.replaceWith(link);
    }
  }
  return doc.body.innerHTML;
}
export function isCanvasFileLink(href: string, baseUrl: string | null): boolean {
  if (!baseUrl) return false;
  try {
    const u = new URL(href, baseUrl);
    return u.origin === new URL(baseUrl).origin && /\/files\/\d+/.test(u.pathname);
  } catch {
    return false;
  }
}

// Elements whose src (and a video's poster) is fetched; Canvas writes them root-relative.
const MEDIA = new Set(['IMG', 'VIDEO', 'AUDIO', 'SOURCE', 'TRACK']);

export function sanitize(html: string, baseUrl: string | null): string {
  const absolute = (value: string) => {
    if (!baseUrl) return value;
    try {
      // Canvas content often uses root-relative links ("/courses/1/files/2") that
      // would otherwise resolve against *our* origin and 404.
      return new URL(value, baseUrl).href;
    } catch {
      return value;
    }
  };

  const hook = (node: Element) => {
    // The markers that let a link open without asking first (context/LeaveContext.tsx) are never the instructor's.
    node.removeAttribute('data-leave-label');
    // A fixed element could cover the app's own screens (a fake sign-in box, a hidden button). .canvas-html's
    // `contain: paint` (index.css) keeps it and every other positioned element inside the box; this is a second layer.
    const style = (node as HTMLElement).style;
    if (style && /fixed/i.test(style.getPropertyValue('position'))) {
      style.removeProperty('position');
      if (!style.length) node.removeAttribute('style');
    }
    if (node.tagName === 'A') {
      const href = node.getAttribute('href');
      node.removeAttribute('download');
      // Only the "Open in a new tab" link drawn under an embed says it leaves; instructor HTML cannot opt out of asking.
      if (node.classList.contains('canvas-embed-open')) node.setAttribute('data-leave-ok', '');
      else node.removeAttribute('data-leave-ok');
      if (href && isCanvasFileLink(absolute(href), baseUrl)) {
        // A real href could download (or open a page that does) on any click, middle-click or
        // ctrl-click. File links get a dead href; the app opens them in the viewer instead.
        node.setAttribute('data-canvas-file', absolute(href));
        node.setAttribute('href', '#');
        node.removeAttribute('target');
        return;
      }
      const link = href ? canvasLink(absolute(href), baseUrl) : null;
      if (href && link) {
        // An assignment, quiz, page, discussion, announcement or course list of this Canvas opens in Courseline: the href is the app's own address (so a
        // middle-click opens it in a new Courseline tab), and a plain click is routed in place (see HtmlContent).
        node.setAttribute('href', canvasLinkRoute(link));
        node.setAttribute('data-canvas-href', absolute(href));
        node.setAttribute('data-canvas-kind', link.kind);
        if (link.kind === 'page') {
          node.setAttribute('data-canvas-course', String(link.courseId));
          node.setAttribute('data-canvas-page', link.slug);
        }
        if (link.kind === 'section') node.setAttribute('data-canvas-section', link.section);
        node.removeAttribute('target');
        node.removeAttribute('rel');
        return;
      }
      if (href) node.setAttribute('href', absolute(href));
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    } else if (MEDIA.has(node.tagName)) {
      for (const attr of ['src', 'poster']) {
        const value = node.getAttribute(attr);
        if (value) node.setAttribute(attr, absolute(value));
      }
    } else if (node.tagName === 'IFRAME') {
      // Only allowed embeds get here (see dropElements). Their own permissions, nothing more; an embedded page may submit
      // its own forms (a guide's search box), a player may go fullscreen.
      const video = embedKind(node.getAttribute('src')) === 'video';
      node.setAttribute('sandbox', `allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox ${video ? 'allow-presentation' : 'allow-forms'}`);
      node.setAttribute('allow', video ? 'autoplay; fullscreen; picture-in-picture; encrypted-media' : 'fullscreen; clipboard-write');
      node.setAttribute('allowfullscreen', '');
      node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      node.setAttribute('loading', 'lazy');
    }
  };
  // Any other iframe left (rewriteFrames turned the web ones into links) is removed whole. So is every field someone
  // could type in (a fake "paste your token" box); only a Markdown task list's checkbox stays, and it cannot be ticked.
  const dropElements = (node: Node) => {
    if (!(node instanceof Element)) return;
    if (node.tagName === 'IFRAME' && !embedKind(node.getAttribute('src'))) node.remove();
    if (node.tagName === 'INPUT') {
      if (node.getAttribute('type')?.toLowerCase() === 'checkbox') node.setAttribute('disabled', '');
      else node.remove();
    }
  };

  DOMPurify.addHook('afterSanitizeAttributes', hook);
  DOMPurify.addHook('uponSanitizeElement', dropElements);
  try {
    return DOMPurify.sanitize(rewriteFrames(html, absolute), {
      // MathML (equations pasted into Canvas's HTML editor) is kept and drawn by the browser.
      USE_PROFILES: { html: true, mathMl: true },
      ADD_TAGS: ['iframe'],
      ADD_ATTR: ['allowfullscreen', 'frameborder'],
      // A <style> tag would restyle the whole app, not just this content (and its rules are dropped with it).
      // Forms and their controls would look like the app's own; their text stays.
      FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option', 'optgroup'],
    });
  } finally {
    DOMPurify.removeHook('afterSanitizeAttributes', hook);
    DOMPurify.removeHook('uponSanitizeElement', dropElements);
  }
}

let katexLoaded: Katex | null = null;

/** KaTeX once `needed` (typed math on screen), loaded on first use; null until then. */
function useKatex(needed: boolean): Katex | null {
  const [katex, setKatex] = useState<Katex | null>(katexLoaded);
  useEffect(() => {
    if (!needed || katex) return;
    let live = true;
    loadKatex().then(
      (k) => {
        katexLoaded = k;
        if (live) setKatex(k);
      },
      () => {}, // offline: the formula stays as typed
    );
    return () => {
      live = false;
    };
  }, [needed, katex]);
  return needed ? katex : null;
}

/**
 * `onPageLink`: called for a plain click on a link to a Canvas page, before Courseline goes to the Pages tab for it.
 * Returns true when it showed the page itself (the Pages tab, already open, expands and scrolls to it).
 */
export function HtmlContent({ html, onPageLink }: { html: string; onPageLink?: (courseId: number, slug: string) => boolean }) {
  const { baseUrl } = useAuth();
  const { openFile } = useFileViewer();
  const navigate = useNavigate();
  const katex = useKatex(useMemo(() => hasTypedMath(html), [html]));
  // Math is drawn after sanitizing: KaTeX reads only the cleaned text and writes its own (safe) markup.
  const clean = useMemo(() => {
    const out = sanitize(html, baseUrl);
    return katex ? renderTypedMath(out, katex) : out;
  }, [html, baseUrl, katex]);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // Canvas file links open in the in-app viewer, whatever the click (plain, ctrl, shift).
    const file = target.closest('a[data-canvas-file]');
    if (file) {
      e.preventDefault();
      openFile(file.getAttribute('data-canvas-file') ?? '', fileLinkName(file) || 'File');
      return;
    }
    // A link to a part of the same text scrolls there, without a step in the history that Back would have to undo.
    const part = target.closest('a')?.getAttribute('href');
    if (part && /^#./.test(part)) {
      e.preventDefault();
      const names = [part.slice(1)];
      try {
        names.push(decodeURIComponent(names[0]));
      } catch {
        /* a stray "%": only the name as written */
      }
      [...e.currentTarget.querySelectorAll('[id], a[name]')].find((el) => names.includes(el.id) || names.includes(el.getAttribute('name') ?? ''))?.scrollIntoView({ block: 'start' });
      return;
    }
    // Assignments, quizzes, pages, posts and course lists open in the app. A modified click keeps the browser's own behavior (new tab…).
    const link = target.closest('a[data-canvas-kind]');
    if (!link || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (link.getAttribute('data-canvas-kind') === 'page' && onPageLink?.(Number(link.getAttribute('data-canvas-course')), link.getAttribute('data-canvas-page') ?? '')) return;
    navigate(link.getAttribute('href') ?? '/', link.getAttribute('data-canvas-section') === 'pages' ? { state: PAGES_TAB_STATE } : undefined);
  };

  return <div className="canvas-html" onClick={onClick} dangerouslySetInnerHTML={{ __html: clean }} />;
}
