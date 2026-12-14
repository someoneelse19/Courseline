// The inbox, from what Canvas's own Inbox loaded (GraphQL and REST).
import type { Conversation, ConversationMessage, MailScope } from '../../api/types';
import { t } from '../../i18n';
import type { CapturedRecord } from '../bridge';
import { asArray, defined, isObj, normalizeIds, type Obj, utc } from './objects';

interface MailEntry {
  conversation: Conversation;
  scopes: Set<MailScope>;
  messages: Map<string, ConversationMessage>;
  at: number; // newest capture that described it
}

/** GraphQL's global ids are base64 of "<Type>-<id>" ("ConversationMessage-123"); the plain id is the number at the end. */
function plainId(v: unknown): string | null {
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string') return null;
  if (/^\d+$/.test(v)) return v;
  try {
    return /^[A-Za-z]+-(\d+)$/.exec(atob(v))?.[1] ?? v;
  } catch {
    return v;
  }
}

const messageFrom = (m: Obj): ConversationMessage | null => {
  // The same message comes with its plain _id (a thread) or only its global id (the list): one key for both.
  const id = plainId(m._id) ?? plainId(m.id);
  const body = m.body;
  if ((typeof id !== 'string' && typeof id !== 'number') || typeof body !== 'string') return null;
  const author = isObj(m.author) ? m.author : {};
  return {
    id: String(id),
    // In UTC "Z" so messages from GraphQL (with an offset) and REST sort together.
    created_at: String(utc(m.createdAt ?? m.created_at ?? '')),
    body,
    author_id: Number(author._id ?? m.author_id) || 0,
    ...(typeof (author.name ?? author.shortName) === 'string' ? { author_name: String(author.name ?? author.shortName).trim() } : {}),
    ...attachmentsFrom(m),
  };
};

/** A message's attachments, REST (display_name) or GraphQL (displayName, or an attachmentsConnection). */
function attachmentsFrom(m: Obj): Pick<ConversationMessage, 'attachments'> {
  const list = Array.isArray(m.attachments) ? asArray(m.attachments) : isObj(m.attachmentsConnection) ? asArray(m.attachmentsConnection.nodes) : [];
  if (!list.length) return {};
  return {
    attachments: list.map((a, i) => ({
      id: Number(plainId(a._id ?? a.id)) || -(i + 1),
      display_name: String(a.display_name ?? a.displayName ?? a.name ?? a.filename ?? '') || t('Attachment'),
      ...(typeof a.url === 'string' ? { url: a.url } : {}),
      ...(typeof (a['content-type'] ?? a.contentType) === 'string' ? { 'content-type': String(a['content-type'] ?? a.contentType) } : {}),
      ...(typeof (a.mime_class ?? a.mimeClass) === 'string' ? { mime_class: String(a.mime_class ?? a.mimeClass) } : {}),
      ...(typeof a.size === 'number' ? { size: a.size } : {}),
    })),
  };
}

/**
 * Every conversation the extension has seen: Canvas's own Inbox (GraphQL, the inbox and the sent folder, newest
 * message of each, and whole threads when one was opened) and REST-shaped answers (what the extension sent). Merged by
 * conversation id; messages by message id.
 */
export function mailFrom(records: readonly CapturedRecord[]): Map<number, MailEntry> {
  const out = new Map<number, MailEntry>();
  const entry = (id: number, at: number) => {
    let e = out.get(id);
    if (!e) {
      e = { conversation: { id, subject: null, workflow_state: 'read', last_message: null, last_message_at: null, message_count: 0, participants: [] }, scopes: new Set(), messages: new Map(), at: 0 };
      out.set(id, e);
    }
    if (at >= e.at) e.at = at;
    return e;
  };
  const addMessages = (e: MailEntry, list: unknown) => {
    for (const m of asArray(list)) {
      const msg = messageFrom(m);
      if (msg) e.messages.set(String(msg.id), { ...e.messages.get(String(msg.id)), ...msg });
    }
  };
  for (const r of [...records].sort((a, b) => a.capturedAt - b.capturedAt)) {
    const graphql = r.kind === 'other' && typeof r.route === 'string' && r.route.startsWith('POST /api/graphql');
    if (graphql) {
      const scope: MailScope = r.variables?.scope === 'sent' ? 'sent' : 'inbox';
      const listQuery = /Conversations?Query/.test(r.route ?? '') && !/Messages/.test(r.route ?? '');
      let budget = 20_000;
      const walk = (v: unknown, depth: number, state?: unknown) => {
        if (budget-- < 0 || depth > 10 || !v || typeof v !== 'object') return;
        if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1, state));
        const o = v as Obj;
        // A participant node ({ workflowState, conversation }) or a conversation node itself.
        const conv = isObj(o.conversation) && 'subject' in o.conversation ? o.conversation : o.__typename === 'Conversation' ? o : null;
        if (conv) {
          const id = Number(conv._id);
          if (Number.isInteger(id) && id > 0) {
            const e = entry(id, r.capturedAt);
            if (listQuery) e.scopes.add(scope);
            const c = e.conversation;
            if (typeof conv.subject === 'string' || conv.subject === null) c.subject = (conv.subject as string | null) ?? c.subject;
            const ws = typeof o.workflowState === 'string' ? o.workflowState : state;
            if (typeof ws === 'string') c.workflow_state = ws.toLowerCase();
            if (typeof conv.conversationMessagesCount === 'number') c.message_count = Math.max(c.message_count, conv.conversationMessagesCount);
            const people = isObj(conv.conversationParticipantsConnection) ? asArray(conv.conversationParticipantsConnection.nodes) : [];
            if (people.length) {
              c.participants = people.map((p, i) => {
                const u = isObj(p.user) ? p.user : {};
                return { id: Number(u._id) || -(i + 1), name: String(u.name ?? u.shortName ?? '').trim() };
              });
            }
            if (typeof conv.contextName === 'string') c.context_name = conv.contextName;
            if (typeof conv.contextAssetString === 'string') c.context_code = conv.contextAssetString;
            if (isObj(conv.conversationMessagesConnection)) addMessages(e, conv.conversationMessagesConnection.nodes);
          }
          return;
        }
        for (const x of Object.values(o)) walk(x, depth + 1, state);
      };
      walk(r.body, 0);
      continue;
    }
    // REST: what the extension sent (kind conversation), or an older Inbox's lists and threads.
    const rest = r.kind === 'conversation' || (r.kind === 'other' && /^GET \/conversations(\/:id)?$/.test(r.route ?? ''));
    if (!rest) continue;
    // A list says its folder (?scope=); a single conversation (a thread, or what was just sent) does not, and shows in
    // Sent anyway when the student wrote in it (see getConversations).
    const listScope: MailScope | null = /[?&]scope=sent/.test(r.url) ? 'sent' : /[?&]scope=inbox/.test(r.url) || (Array.isArray(r.body) && r.kind === 'other') ? 'inbox' : null;
    for (const original of Array.isArray(r.body) ? asArray(r.body) : isObj(r.body) ? [r.body] : []) {
      const c: Obj = { ...original }; // a copy: the snapshot's own data is never changed
      const id = Number(c.id);
      if (!Number.isInteger(id) || id <= 0 || typeof c.subject === 'undefined') continue;
      const e = entry(id, r.capturedAt);
      if (listScope) e.scopes.add(listScope);
      // In the sent folder Canvas names the student's own newest message last_authored_message(_at).
      if (listScope === 'sent' && typeof c.last_authored_message === 'string') {
        c.last_message = c.last_authored_message;
        c.last_message_at = c.last_authored_message_at;
      }
      delete c.last_authored_message;
      delete c.last_authored_message_at;
      const n = normalizeIds(c) as unknown as Conversation;
      if (typeof n.last_message_at === 'string') n.last_message_at = utc(n.last_message_at);
      e.conversation = { ...e.conversation, ...defined(n as unknown as Obj), participants: n.participants?.length ? n.participants : e.conversation.participants } as Conversation;
      delete e.conversation.messages;
      addMessages(e, c.messages);
    }
  }
  // Newest message and count from the messages seen.
  for (const e of out.values()) {
    const list = [...e.messages.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const c = e.conversation;
    // The people who wrote come first (as the API lists the sender first); GraphQL lists everyone in its own order.
    const authors = new Set([...e.messages.values()].map((m) => m.author_name).filter(Boolean));
    c.participants = [...c.participants].sort((a, b) => Number(authors.has(b.name)) - Number(authors.has(a.name)));
    if (list[0] && (!c.last_message_at || list[0].created_at >= c.last_message_at)) {
      c.last_message = list[0].body;
      c.last_message_at = list[0].created_at;
    }
    c.message_count = Math.max(c.message_count, list.length);
  }
  return out;
}
