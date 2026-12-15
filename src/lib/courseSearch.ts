// account-search: the word search over a course's text that both the Claude connector's `search_course` tool and the
// course header's search panel use. Pure: the callers fetch the syllabus, pages, assignments… and turn each into
// plain text (Markdown for the connector, text for the app); this finds the ones that mention every word, counts the
// mentions and cuts a snippet around the first one.
import type { Assignment, CourseFile, DiscussionTopic, Page, SmartSearchResult } from '../api/types';
import { canvasLink, canvasLinkRoute } from './html';

/** Lowercase, accents removed, for matching what the student typed against Canvas text. */
export const foldText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The words of a query worth looking for (folded; one-letter words dropped). */
export const searchWords = (query: string): string[] => foldText(query).split(/\s+/).filter((w) => w.length > 1);

export interface SearchSource<T> {
  item: T;
  text: string;
}

export interface SearchHit<T> {
  item: T;
  /** How many times the words appear in all, the ranking. */
  count: number;
  /** About 400 characters around the first word's first mention, with … where it was cut. */
  snippet: string;
}

/**
 * The sources whose text mentions every word, most mentions first (ties keep the sources' order), at most `limit`.
 * `words` come from searchWords; an empty list matches nothing.
 */
export function searchSources<T>(words: string[], sources: SearchSource<T>[], limit = 15): SearchHit<T>[] {
  if (!words.length) return [];
  return sources
    .map((s) => {
      const text = s.text.replace(/\s+/g, ' ');
      const folded = foldText(text);
      if (!words.every((w) => folded.includes(w))) return null;
      const count = words.reduce((n, w) => n + folded.split(w).length - 1, 0);
      const at = folded.indexOf(words[0]);
      const snippet = `${at > 150 ? '…' : ''}${text.slice(Math.max(0, at - 150), at + 250).trim()}${at + 250 < text.length ? '…' : ''}`;
      return { item: s.item, count, snippet };
    })
    .filter((h): h is SearchHit<T> => h !== null)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

// ---------- the course header's search panel ----------

export type CourseSearchKind = 'syllabus' | 'page' | 'assignment' | 'announcement' | 'discussion' | 'file';

/** One match in the search panel: an in-app route (`to`), or a file to open in the viewer. */
export interface CourseSearchResult {
  kind: CourseSearchKind;
  title: string;
  snippet: string;
  to?: string;
  file?: { url: string; name: string };
}

/** What the local search reads; each part may be missing (Canvas refused it, or the course hides it). */
export interface CourseContent {
  syllabus?: string | null;
  pages?: Page[] | null;
  assignments?: Assignment[] | null;
  announcements?: DiscussionTopic[] | null;
  discussions?: DiscussionTopic[] | null;
  files?: CourseFile[] | null;
}

/**
 * The word search over a course (searchSources), as the panel shows it: the syllabus, pages, assignments,
 * announcements and discussions by their text and title, files by their name. `toText` turns Canvas HTML into text.
 */
export function searchCourseContent(courseId: number, query: string, content: CourseContent, toText: (html: string) => string, limit = 30): CourseSearchResult[] {
  const base = `/courses/${courseId}`;
  type Item = Omit<CourseSearchResult, 'snippet'>;
  const sources: SearchSource<Item>[] = [];
  const add = (item: Item, html: string) => sources.push({ item, text: toText(html) });
  if (content.syllabus) add({ kind: 'syllabus', title: 'Syllabus', to: `${base}/syllabus` }, content.syllabus);
  for (const p of content.pages ?? []) {
    if (!p.url) continue;
    add({ kind: 'page', title: p.title ?? p.url, to: `${base}?page=${encodeURIComponent(p.url)}` }, `<p>${escapeHtml(p.title ?? '')}</p>${p.body ?? ''}`);
  }
  for (const a of content.assignments ?? []) add({ kind: 'assignment', title: a.name, to: `${base}/assignments/${a.id}` }, `<p>${escapeHtml(a.name)}</p>${a.description ?? ''}`);
  for (const [kind, list] of [['announcement', content.announcements], ['discussion', content.discussions]] as const) {
    for (const topic of list ?? []) {
      add({ kind, title: topic.title, to: `${base}/${kind === 'announcement' ? 'announcements' : 'discussions'}/${topic.id}` }, `<p>${escapeHtml(topic.title)}</p>${topic.message ?? ''}`);
    }
  }
  const fileSources = (content.files ?? []).map((f) => ({ item: { kind: 'file', title: f.display_name, file: { url: f.url, name: f.display_name } } as Item, text: f.display_name }));
  return searchSources(searchWords(query), [...sources, ...fileSources], limit).map((h) => ({ ...h.item, snippet: h.snippet }));
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const SMART_KINDS: Record<string, CourseSearchKind> = { WikiPage: 'page', Assignment: 'assignment', Announcement: 'announcement', DiscussionTopic: 'discussion' };

/** A Smart Search match as the panel shows it; null for a kind of content Courseline does not open itself. */
export function smartSearchResult(r: SmartSearchResult, courseId: number, baseUrl: string | null, toText: (html: string) => string): CourseSearchResult | null {
  const kind = SMART_KINDS[r.content_type];
  if (!kind) return null;
  const link = canvasLink(r.html_url, baseUrl);
  const base = `/courses/${courseId}`;
  const to =
    link && link.kind !== 'section'
      ? canvasLinkRoute(link)
      : kind === 'assignment'
        ? `${base}/assignments/${r.content_id}`
        : kind === 'announcement'
          ? `${base}/announcements/${r.content_id}`
          : kind === 'discussion'
            ? `${base}/discussion_topics/${r.content_id}`
            : null;
  if (!to) return null;
  const text = toText(r.body ?? '').replace(/\s+/g, ' ').trim();
  return { kind, title: r.title, snippet: text.length > 300 ? `${text.slice(0, 300).trim()}…` : text, to };
}
