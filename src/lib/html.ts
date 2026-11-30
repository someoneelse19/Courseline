// Reading Canvas HTML (assignment descriptions, wiki pages, submission bodies) without rendering it.
// DOMParser builds an inert document: scripts don't run and images don't load.

export interface LinkedFile {
  id: string;
  name: string;
  url: string;
}

/** A Canvas file link's label: its screen-reader text when it has one, without the "Download" prefix Canvas adds. */
export function fileLinkName(link: Element): string {
  const label = link.querySelector('.screenreader-only')?.textContent?.trim() || link.getAttribute('aria-label') || link.textContent || '';
  return label.replace(/^\s*(Descargar|Download)\s+/i, '').trim();
}

/** Files linked from Canvas HTML, once each, in document order. Links without a readable name are skipped. */
export function linkedFiles(html: string): LinkedFile[] {
  if (!html) return [];
  const files = new Map<string, LinkedFile>();
  new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href*="/files/"]').forEach((link) => {
    const url = link.getAttribute('href') ?? '';
    const id = link.getAttribute('data-id') || url.match(/\/files\/(\d+)/)?.[1];
    const name = fileLinkName(link);
    if (id && name && !files.has(id)) files.set(id, { id, name, url });
  });
  return [...files.values()];
}

export interface EmbeddedImage {
  src: string;
  /** Set when the image is a Canvas file (`/files/123/...`). */
  fileId?: string;
}

/**
 * Pictures shown in Canvas HTML, once each, in document order. Equations are left out: Canvas draws them as images
 * but keeps their LaTeX, which is what the export uses.
 */
export function embeddedImages(html: string): EmbeddedImage[] {
  if (!html) return [];
  const images = new Map<string, EmbeddedImage>();
  new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src')?.trim() ?? '';
    if (!src || img.hasAttribute('data-equation-content') || src.includes('/equation_images/') || images.has(src)) return;
    const fileId = src.match(/\/files\/(\d+)/)?.[1];
    images.set(src, fileId ? { src, fileId } : { src });
  });
  return [...images.values()];
}

/** The plain text of an HTML fragment. */
export function htmlText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
}

/** A link in Canvas HTML to something Courseline shows itself: an assignment, a classic quiz or a wiki page. */
export type CanvasLink =
  | { kind: 'assignment'; courseId: number; assignmentId: number }
  | { kind: 'quiz'; courseId: number; quizId: number }
  | { kind: 'page'; courseId: number; slug: string };

/**
 * What a link points at, when it is this Canvas's assignment (/courses/1/assignments/2), quiz (/courses/1/quizzes/3)
 * or page (/courses/1/pages/some-slug, or the older /wiki/). Root-relative links count; a query or #anchor is ignored.
 */
export function canvasLink(href: string | null | undefined, baseUrl: string | null): CanvasLink | null {
  if (!href || !baseUrl) return null;
  let u: URL;
  try {
    u = new URL(href, baseUrl);
    if (u.origin !== new URL(baseUrl).origin) return null;
  } catch {
    return null;
  }
  const m = /^\/courses\/(\d+)\/(assignments|quizzes|pages|wiki)\/([^/]+)\/?$/.exec(u.pathname);
  if (!m) return null;
  const courseId = Number(m[1]);
  if (m[2] === 'pages' || m[2] === 'wiki') {
    let slug: string;
    try {
      slug = decodeURIComponent(m[3]);
    } catch {
      slug = m[3];
    }
    return { kind: 'page', courseId, slug };
  }
  if (!/^\d+$/.test(m[3])) return null; // "syllabus", "new"…: not one assignment
  return m[2] === 'assignments' ? { kind: 'assignment', courseId, assignmentId: Number(m[3]) } : { kind: 'quiz', courseId, quizId: Number(m[3]) };
}

/** Where Courseline shows a Canvas link's target (a quiz goes through its redirect to the assignment it belongs to). */
export function canvasLinkRoute(link: CanvasLink): string {
  if (link.kind === 'assignment') return `/courses/${link.courseId}/assignments/${link.assignmentId}`;
  if (link.kind === 'quiz') return `/courses/${link.courseId}/quizzes/${link.quizId}`;
  return `/courses/${link.courseId}?page=${encodeURIComponent(link.slug)}`;
}

export interface LinkedAssignment {
  link: Extract<CanvasLink, { kind: 'assignment' | 'quiz' }>;
  /** The link's text, for when the assignment itself cannot be loaded. */
  text: string;
}

/** Assignments and quizzes linked from Canvas HTML, once each, in document order. */
export function linkedAssignments(html: string, baseUrl: string | null): LinkedAssignment[] {
  if (!html || !baseUrl) return [];
  const found = new Map<string, LinkedAssignment>();
  new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]').forEach((a) => {
    const link = canvasLink(a.getAttribute('href'), baseUrl);
    if (!link || link.kind === 'page') return;
    const key = link.kind === 'assignment' ? `a:${link.courseId}:${link.assignmentId}` : `q:${link.courseId}:${link.quizId}`;
    if (!found.has(key)) found.set(key, { link, text: (a.textContent ?? '').trim() });
  });
  return [...found.values()];
}
