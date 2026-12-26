// Pure helpers for the Messages screen: thread layout (days, runs of messages by one person), who a conversation is
// with, and plain-text bodies with clickable links. No React.
import type { Conversation, ConversationChange, ConversationMessage, ConversationParticipant, MailScope, MessageAttachment, Recipient } from '../api/types';
import { getLocale, t } from '../i18n';
import { withClock } from './systemClock';
import { isCut, withMore } from '../api/cutList';

/** What a thread needs to know of a message (Messages' own, or a reply to an announcement or discussion). */
export interface Threaded {
  id: number | string;
  created_at: string;
  author_id?: number; // unknown for an anonymous reply
}

export interface Bubble<M extends Threaded = ConversationMessage> {
  message: M;
  mine: boolean;
  /** First of a run by the same person: show their name above (in group threads). */
  first: boolean;
  /** Last of a run: show the time under it. */
  last: boolean;
}

export interface DayGroup<M extends Threaded = ConversationMessage> {
  day: string; // YYYY-MM-DD, local time
  bubbles: Bubble<M>[];
}

const RUN_GAP_MS = 10 * 60e3; // a gap longer than this starts a new run, even from the same person

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Oldest first, grouped by day, each message marked as the start / end of a run by one author. */
export function threadDays<M extends Threaded>(messages: readonly M[], meId: number | null): DayGroup<M>[] {
  const sorted = [...messages].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const days: DayGroup<M>[] = [];
  sorted.forEach((m, i) => {
    const day = localDay(m.created_at);
    if (days.at(-1)?.day !== day) days.push({ day, bubbles: [] });
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const sameRun = (a?: M, b?: M) =>
      !!a && !!b && a.author_id !== undefined && a.author_id === b.author_id && localDay(a.created_at) === localDay(b.created_at) && Math.abs(Date.parse(b.created_at) - Date.parse(a.created_at)) < RUN_GAP_MS;
    days.at(-1)!.bubbles.push({ message: m, mine: meId !== null && Number(m.author_id) === meId, first: !sameRun(prev, m), last: !sameRun(m, next) });
  });
  return days;
}

/** The people a conversation is with: everyone but the student (by id, or by name when ids are unknown). */
export function otherPeople(c: Pick<Conversation, 'participants'>, meId: number | null, meName?: string | null): ConversationParticipant[] {
  const me = meName?.trim();
  const others = c.participants.filter((p) => (meId === null || Number(p.id) !== meId) && (!me || p.name.trim() !== me));
  return others.length ? others : c.participants;
}

/** "Ana, Luis and Eva", or "Ana, Luis and 2 others" from four people on. */
export function peopleLabel(people: readonly ConversationParticipant[]): string {
  const names = people.map((p) => p.name).filter(Boolean);
  if (!names.length) return t('(no one)');
  if (names.length <= 3) return [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(` ${t('and')} `);
  return t('{first}, {second} and {n} others', { first: names[0], second: names[1], n: names.length - 2 });
}

/** What a conversation is called, like a group chat: its subject, or who it is with when it has none. */
export function chatName(c: Pick<Conversation, 'subject'>, people: readonly ConversationParticipant[]): string {
  return c.subject?.trim() || peopleLabel(people);
}

/** What the circle beside a conversation takes its initials from: the person it is with, or the first names of the first two. */
export function chatFaces(people: readonly ConversationParticipant[]): string {
  const names = people.map((p) => p.name.trim()).filter(Boolean);
  return names.length > 1 ? names.slice(0, 2).map((n) => n.split(/\s+/)[0]).join(' ') : (names[0] ?? '');
}

/**
 * One list, like a texting app: the inbox and the sent folder together, each conversation once, newest activity
 * first. Archived ones are left out, though Canvas keeps them in the sent folder: archiving takes a conversation away.
 * Where it is in both, the newer of its two last messages wins, and it is unread if the inbox says so.
 * A folder read only in part (isCut) ends the list at its oldest conversation read: past it the other folder's would
 * show where older ones of its own are still to load. The list is then marked `more` too.
 */
export function mergeFolders(inbox: readonly Conversation[], sent: readonly Conversation[]): Conversation[] {
  const byId = new Map<string, Conversation>();
  for (const c of [...inbox, ...sent]) {
    const key = String(c.id);
    const had = byId.get(key);
    if (!had) {
      byId.set(key, c);
      continue;
    }
    const newer = String(c.last_message_at ?? '') > String(had.last_message_at ?? '') ? c : had;
    byId.set(key, {
      ...had,
      ...c,
      last_message: newer.last_message,
      last_message_at: newer.last_message_at,
      workflow_state: had.workflow_state === 'unread' || c.workflow_state === 'unread' ? 'unread' : (had.workflow_state ?? c.workflow_state),
      participants: had.participants.length >= c.participants.length ? had.participants : c.participants,
    });
  }
  const merged = [...byId.values()].filter((c) => c.workflow_state !== 'archived').sort((a, b) => String(b.last_message_at ?? '').localeCompare(String(a.last_message_at ?? '')));
  const cut = [inbox, sent].filter(isCut);
  if (!cut.length) return merged;
  const oldest = (list: readonly Conversation[]) => list.reduce((min, c) => (c.last_message_at && (!min || c.last_message_at < min) ? c.last_message_at : min), '');
  const end = cut.map(oldest).reduce((a, b) => (a > b ? a : b));
  return withMore(end ? merged.filter((c) => String(c.last_message_at ?? '') >= end) : merged, true);
}

export type AttachmentKind = 'image' | 'pdf' | 'doc' | 'sheet' | 'slides' | 'code' | 'video' | 'audio' | 'archive' | 'file';

/** What kind of file an attachment is, from Canvas's mime class, its content type, or its name. */
export function attachmentKind(a: Pick<MessageAttachment, 'display_name' | 'mime_class' | 'content-type'>): AttachmentKind {
  const type = (a['content-type'] ?? '').toLowerCase();
  const ext = /\.([a-z0-9]+)$/i.exec(a.display_name)?.[1]?.toLowerCase() ?? '';
  const mc = (a.mime_class ?? '').toLowerCase();
  if (mc === 'image' || type.startsWith('image/') || /^(png|jpe?g|gif|webp|bmp|svg|heic|avif)$/.test(ext)) return 'image';
  if (mc === 'pdf' || type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mc === 'doc' || /^(docx?|odt|rtf|txt|md)$/.test(ext)) return 'doc';
  if (mc === 'xls' || /^(xlsx?|ods|csv)$/.test(ext)) return 'sheet';
  if (mc === 'ppt' || /^(pptx?|odp|key)$/.test(ext)) return 'slides';
  if (mc === 'code' || /^(java|py|js|ts|tsx|c|cpp|h|cs|rb|go|rs|html|css|json|xml|sql|m|r|ipynb)$/.test(ext)) return 'code';
  if (mc === 'video' || type.startsWith('video/') || /^(mp4|mov|webm|avi|mkv)$/.test(ext)) return 'video';
  if (mc === 'audio' || type.startsWith('audio/') || /^(mp3|wav|m4a|ogg|flac)$/.test(ext)) return 'audio';
  if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return 'archive';
  return 'file';
}

export type Segment = { text: string } | { href: string; text: string };

/** Plain text split into text and http(s) links (bodies are never rendered as HTML). */
export function linkify(text: string): Segment[] {
  const out: Segment[] = [];
  const re = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ href: m[0], text: m[0] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** A message being answered, as it is quoted: who wrote it and the start of what it said. */
export interface QuotedMessage {
  name: string;
  text: string;
}

// Canvas's inbox has no "reply to this message": a message only joins the conversation. So the one being answered goes
// in the text, the way email does it: a last line "> Ana: When is it due?". Courseline draws that line as a quote; in
// Canvas and in its emails it reads as one. It goes last so that previews (Canvas's inbox, notifications) start with
// the answer.
const QUOTE_LINE = /\n\s*\n> ([^\n:]+): ([^\n]*)\s*$/;
const QUOTE_MAX = 140;

/** A message with the student's Canvas signature under it, as Canvas's inbox writes it; once, when it ends with it already. */
export function withSignature(text: string, signature: string | null): string {
  const body = text.trim();
  return !signature || body.endsWith(signature.trim()) ? body : `${body}\n\n${signature.trim()}`;
}

/** The text to send for an answer to one message. */
export function withQuote(text: string, quoted: QuotedMessage): string {
  const line = quoted.text.replace(/\s+/g, ' ').trim();
  const short = line.length > QUOTE_MAX ? `${line.slice(0, QUOTE_MAX).trimEnd()}…` : line;
  return `${text.trim()}\n\n> ${quoted.name.replace(/[:\s]+/g, ' ').trim()}: ${short}`;
}

/** A message's own text, and what it answers when it ends with a quote (see withQuote). */
export function splitQuote(body: string): { text: string; quoted?: QuotedMessage } {
  const m = QUOTE_LINE.exec(body);
  return m && m.index > 0 ? { text: body.slice(0, m.index), quoted: { name: m[1], text: m[2] } } : { text: body };
}

/** Plain text as the HTML Canvas wants for a reply to a post: everything escaped, web links clickable, line breaks kept. */
export function textToHtml(text: string): string {
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const body = linkify(text.trim()).map((s) => ('href' in s ? `<a href="${escape(s.href)}">${escape(s.text)}</a>` : escape(s.text)));
  return `<p>${body.join('').replace(/\r?\n/g, '<br>')}</p>`;
}

/** For the list: the time today, the weekday this week, the date before that. */
export function listTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  const locale = getLocale();
  if (localDay(iso) === localDay(now.toISOString())) return d.toLocaleTimeString(locale, withClock({ hour: 'numeric', minute: '2-digit' }));
  if (now.getTime() - d.getTime() < 6 * 86400e3) return d.toLocaleDateString(locale, { weekday: 'short' });
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** For a day separator in the thread: "Today", "Yesterday", or the date. */
export function dayHeading(day: string, now: Date = new Date()): string {
  const today = localDay(now.toISOString());
  const yesterday = localDay(new Date(now.getTime() - 86400e3).toISOString());
  if (day === today) return t('Today');
  if (day === yesterday) return t('Yesterday');
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(getLocale(), { weekday: 'long', month: 'long', day: 'numeric', ...(y !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }));

/**
 * Canvas's own compose link (…/conversations?context_id=course_1&user_id=5&user_name=Ana): which course and person
 * a new message is for. Courseline's /messages/new takes the same parameters.
 */
export function composeTarget(search: string): ComposeTarget {
  const q = new URLSearchParams(search);
  const course = /^course_(\d+)$/.exec(q.get('context_id') ?? '')?.[1] ?? q.get('course');
  const user = q.get('user_id') ?? q.get('to');
  const group = q.get('group');
  return {
    courseId: course && /^\d+$/.test(course) ? Number(course) : null,
    userId: user && /^\d+$/.test(user) ? Number(user) : null,
    userName: q.get('user_name') ?? q.get('name'),
    groupId: group && /^\d+$/.test(group) ? Number(group) : null,
  };
}

/** Who and what a compose address names (composeTarget); `groupId`: a group to write to as a whole (`?group=`). */
export interface ComposeTarget {
  courseId: number | null;
  userId: number | null;
  userName: string | null;
  groupId: number | null;
}

/** A forward's subject: "Fwd: " before the conversation's (once). */
export const forwardSubject = (subject: string | null | undefined): string => {
  const s = (subject ?? '').trim();
  return /^fwd?:/i.test(s) ? s : `Fwd: ${s}`.trim();
};

/** Everyone the student has been in a conversation with, most recent first (by the conversation's last message). */
export function contactedIds(conversations: readonly Pick<Conversation, 'participants' | 'last_message_at'>[], meId: number | null): number[] {
  const latest = new Map<number, string>();
  for (const c of conversations) {
    for (const p of c.participants) {
      const id = Number(p.id);
      if (id === meId) continue;
      const at = c.last_message_at ?? '';
      if (!latest.has(id) || at > latest.get(id)!) latest.set(id, at);
    }
  }
  return [...latest].sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id);
}

/** Lower case without accents, so "gomez" finds "Gómez". */
export const foldName = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Who to offer in New message: the people matching `query` (all of them when it is empty), each once, at most `limit`.
 * People the student has written with come first (most recent first), then names starting with the query, then the
 * rest by name.
 */
export function pickRecipients<T extends Recipient>(people: readonly T[], query: string, contacted: readonly number[], limit: number): T[] {
  const q = foldName(query.trim());
  const rank = new Map(contacted.map((id, i) => [id, i]));
  const seen = new Set<number>();
  const found: { p: T; folded: string }[] = [];
  for (const p of people) {
    const id = Number(p.id);
    const folded = foldName(p.name);
    if (seen.has(id) || (q && !folded.includes(q))) continue;
    seen.add(id);
    found.push({ p, folded });
  }
  const starts = (f: string) => !!q && (f.startsWith(q) || f.includes(` ${q}`));
  return found
    .sort((a, b) => {
      const ra = rank.get(Number(a.p.id)) ?? Infinity;
      const rb = rank.get(Number(b.p.id)) ?? Infinity;
      if (ra !== rb) return ra - rb;
      const sa = starts(a.folded);
      if (sa !== starts(b.folded)) return sa ? -1 : 1;
      return a.p.name.localeCompare(b.p.name);
    })
    .slice(0, limit)
    .map((x) => x.p);
}

// --- messages area: folders, thread actions, filters and search -------------------------------------------------------

/**
 * Which list Messages shows. `all` is the inbox and the sent folder together (`mergeFolders`); the others are Canvas's
 * own folders (`scope=`), read with a token only. `comments` is the inbox's "Submission comments": not conversations but
 * the student's submissions with comments (`CommentList.tsx`).
 */
export type MailView = 'all' | 'unread' | 'starred' | 'archived' | 'sent' | 'comments';
export const MAIL_VIEWS: readonly MailView[] = ['all', 'unread', 'starred', 'archived', 'sent', 'comments'];

/** What the student can do to a conversation from its thread (and, by swiping, from the list: `read` is only there). */
export type ConversationAction = 'star' | 'unstar' | 'archive' | 'unarchive' | 'read' | 'unread' | 'delete';

/** The PUT body for an action (`delete` is a DELETE instead, so null). Unarchiving puts it back as read, as Canvas does. */
export function actionChange(action: ConversationAction): ConversationChange | null {
  switch (action) {
    case 'star':
      return { starred: true };
    case 'unstar':
      return { starred: false };
    case 'archive':
      return { workflow_state: 'archived' };
    case 'unarchive':
      return { workflow_state: 'read' };
    case 'read':
      return { workflow_state: 'read' };
    case 'unread':
      return { workflow_state: 'unread' };
    case 'delete':
      return null;
  }
}

/** A conversation after an action, or null when it is gone (deleted). */
export function applyAction<C extends Pick<Conversation, 'workflow_state' | 'starred'>>(c: C, action: ConversationAction): C | null {
  const change = actionChange(action);
  return change ? { ...c, ...change } : null;
}

/** Whether a conversation still belongs in a folder after a change (an archived one leaves the inbox, and so on). */
export function belongsIn(c: Pick<Conversation, 'workflow_state' | 'starred'>, scope: MailScope): boolean {
  switch (scope) {
    case 'inbox':
      return c.workflow_state !== 'archived';
    case 'unread':
      return c.workflow_state === 'unread';
    case 'archived':
      return c.workflow_state === 'archived';
    case 'starred':
      return c.starred !== false;
    case 'sent':
      return true;
  }
}

/**
 * A loaded folder after an action on conversation `id`, at once (the server copy follows): the conversation changed,
 * or dropped when it no longer belongs there. Conversations it does not hold are left for the reload to add.
 */
export function listAfterAction<C extends Conversation>(list: readonly C[], scope: MailScope, id: number, action: ConversationAction): C[] {
  return list.flatMap((c) => {
    if (Number(c.id) !== id) return [c];
    const next = applyAction(c, action);
    return next && belongsIn(next, scope) ? [next] : [];
  });
}

/** How the inbox's unread count moves when an action changes a conversation from `before`. */
export function unreadDelta(before: Pick<Conversation, 'workflow_state'>, action: ConversationAction): number {
  const was = before.workflow_state === 'unread';
  const after = applyAction({ workflow_state: before.workflow_state, starred: undefined }, action);
  const is = after?.workflow_state === 'unread';
  return was === is ? 0 : is ? 1 : -1;
}

/** Canvas's `filter[]` values for a course and/or a person ("course_12", "user_5"). */
export function mailFilter(courseId: number | null, userId: number | null): string[] {
  return [...(courseId ? [`course_${courseId}`] : []), ...(userId ? [`user_${userId}`] : [])];
}

/** Whether a conversation passes every `filter[]` value (for data Canvas did not filter itself: the extension's). */
export function matchesMailFilter(c: Pick<Conversation, 'context_code' | 'participants'>, filter: readonly string[]): boolean {
  return filter.every((f) => {
    const user = /^user_(\d+)$/.exec(f);
    if (user) return c.participants.some((p) => Number(p.id) === Number(user[1]));
    return c.context_code === f;
  });
}

/** Everyone the student has conversations with (in what is loaded), each once, by name: the person filter's choices. */
export function correspondents(conversations: readonly Pick<Conversation, 'participants'>[], meId: number | null): ConversationParticipant[] {
  const byId = new Map<number, ConversationParticipant>();
  for (const c of conversations) for (const p of c.participants) if (Number(p.id) !== meId && p.name && !byId.has(Number(p.id))) byId.set(Number(p.id), p);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The loaded conversations matching a search, in their order: every word of the query (accents and case ignored) must
 * be in the subject, the last message, a participant's name or the course name.
 */
export function searchConversations<C extends Pick<Conversation, 'subject' | 'last_message' | 'participants' | 'context_name'>>(list: readonly C[], query: string): C[] {
  const words = foldName(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...list];
  return list.filter((c) => {
    const text = foldName([c.subject ?? '', c.last_message ?? '', c.context_name ?? '', ...c.participants.map((p) => p.name)].join(' '));
    return words.every((w) => text.includes(w));
  });
}
