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

/** `text` in at most about `max` characters: cut at the end of a word, with "…", when it is longer. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const space = cut.search(/\s+\S*$/);
  // One word longer than all the room (an address): there is no better place to cut it.
  return `${(space > 0 ? cut.slice(0, space) : text.slice(0, max)).replace(/[\s,;:]+$/, '')}…`;
}

/**
 * The start of an HTML text on one line, for a list's preview. Longer than the two lines shown, which end in "…"
 * by themselves (`line-clamp-2`). Paragraphs are kept apart by a space.
 */
export function previewText(html: string, max = 400): string {
  return shorten(htmlText(html.replace(/<(?:br\b|\/(?:p|div|li|h[1-6]|tr|td|blockquote)\b)/gi, ' $&')).replace(/\s+/g, ' ').trim(), max);
}

/**
 * A course tab a Canvas list link (/courses/1/modules, /courses/1/grades…) opens in Courseline. `home` is the bare
 * course address, which opens the course's own first tab (CourseLayout); `pages` always opens the Pages tab.
 */
export type CourseSection = 'home' | 'pages' | 'assignments' | 'syllabus' | 'announcements' | 'discussions' | 'people' | 'files' | 'grades';

/**
 * A link in Canvas HTML to something Courseline shows itself: an assignment, a classic quiz, a wiki page, a discussion
 * or an announcement, or one of the course's lists (a tab).
 */
export type CanvasLink =
  | { kind: 'assignment'; courseId: number; assignmentId: number }
  | { kind: 'quiz'; courseId: number; quizId: number }
  | { kind: 'page'; courseId: number; slug: string }
  | { kind: 'discussion'; courseId: number; topicId: number }
  | { kind: 'announcement'; courseId: number; topicId: number }
  | { kind: 'section'; courseId: number; section: CourseSection }
  /** One item of a unit (/courses/1/modules/items/7): what it is is looked up when it opens (ModuleItemRedirect). */
  | { kind: 'moduleItem'; courseId: number; itemId: number }
  /** A group (/groups/3), or one of its discussions or announcements. */
  | { kind: 'group'; groupId: number; topicId?: number; announcement?: boolean };

// Canvas list addresses (after /courses/:id) and the tab that shows them. `files/folder/…` and `users/:id` keep to their tab.
const SECTIONS: Array<[RegExp, CourseSection]> = [
  [/^(modules|modules\/\d+|pages|wiki)$/, 'pages'],
  [/^assignments$/, 'assignments'],
  [/^assignments\/syllabus$/, 'syllabus'],
  [/^grades(\/\d+)?$/, 'grades'],
  [/^files(\/folder(\/.*)?)?$/, 'files'],
  [/^announcements$/, 'announcements'],
  [/^discussion_topics$/, 'discussions'],
  [/^users(\/\d+)?$/, 'people'],
];

/**
 * What a link points at, when it is this Canvas's assignment (/courses/1/assignments/2), quiz (/courses/1/quizzes/3),
 * one unit item (/courses/1/modules/items/7), a group or its discussions (/groups/3/discussion_topics/4),
 * page (/courses/1/pages/some-slug, or the older /wiki/), discussion (/courses/1/discussion_topics/4), announcement
 * (/courses/1/announcements/5) or one of the course's lists (SECTIONS). Root-relative links count; a query or #anchor
 * is ignored.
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
  const group = /^\/groups\/(\d+)(?:\/(discussion_topics|announcements)\/(\d+))?(?:\/.*)?$/.exec(u.pathname);
  if (group) {
    const groupId = Number(group[1]);
    if (!group[2]) return { kind: 'group', groupId };
    return { kind: 'group', groupId, topicId: Number(group[3]), ...(group[2] === 'announcements' ? { announcement: true } : {}) };
  }
  const home = /^\/courses\/(\d+)\/?$/.exec(u.pathname);
  if (home) return { kind: 'section', courseId: Number(home[1]), section: 'home' };
  const course = /^\/courses\/(\d+)\/(.+?)\/?$/.exec(u.pathname);
  if (!course) return null;
  const courseId = Number(course[1]);
  const item = /^modules\/items\/(\d+)$/.exec(course[2]);
  if (item) return { kind: 'moduleItem', courseId, itemId: Number(item[1]) };
  const section = SECTIONS.find(([re]) => re.test(course[2]))?.[1];
  if (section) return { kind: 'section', courseId, section };
  const m = /^(assignments|quizzes|pages|wiki|discussion_topics|announcements)\/([^/]+)$/.exec(course[2]);
  if (!m) return null;
  if (m[1] === 'pages' || m[1] === 'wiki') {
    let slug: string;
    try {
      slug = decodeURIComponent(m[2]);
    } catch {
      slug = m[2];
    }
    return { kind: 'page', courseId, slug };
  }
  if (!/^\d+$/.test(m[2])) return null; // "new", "edit"…: not one item
  const id = Number(m[2]);
  if (m[1] === 'assignments') return { kind: 'assignment', courseId, assignmentId: id };
  if (m[1] === 'quizzes') return { kind: 'quiz', courseId, quizId: id };
  return m[1] === 'announcements' ? { kind: 'announcement', courseId, topicId: id } : { kind: 'discussion', courseId, topicId: id };
}

/** Navigation state that opens the Pages tab even when the course's Canvas home is another tab (see CourseLayout). */
export const PAGES_TAB_STATE = { pagesTab: true } as const;

/**
 * Where Courseline shows a Canvas link's target. A quiz goes through its redirect to the assignment it belongs to, and
 * a discussion_topics link through TopicRedirect, since Canvas links announcements that way too.
 */
export function canvasLinkRoute(link: CanvasLink): string {
  if (link.kind === 'group') {
    const base = `/groups/${link.groupId}`;
    return link.topicId == null ? base : `${base}/${link.announcement ? 'announcements' : 'discussions'}/${link.topicId}`;
  }
  const base = `/courses/${link.courseId}`;
  switch (link.kind) {
    case 'moduleItem':
      return `${base}/modules/items/${link.itemId}`;
    case 'assignment':
      return `${base}/assignments/${link.assignmentId}`;
    case 'quiz':
      return `${base}/quizzes/${link.quizId}`;
    case 'page':
      return `${base}?page=${encodeURIComponent(link.slug)}`;
    case 'discussion':
      return `${base}/discussion_topics/${link.topicId}`;
    case 'announcement':
      return `${base}/announcements/${link.topicId}`;
    case 'section':
      return link.section === 'pages' || link.section === 'home' ? base : `${base}/${link.section}`;
  }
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
    if (!link || (link.kind !== 'assignment' && link.kind !== 'quiz')) return;
    const key = link.kind === 'assignment' ? `a:${link.courseId}:${link.assignmentId}` : `q:${link.courseId}:${link.quizId}`;
    if (!found.has(key)) found.set(key, { link, text: (a.textContent ?? '').trim() });
  });
  return [...found.values()];
}
