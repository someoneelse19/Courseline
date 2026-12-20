// Inbox (conversations) and a course's people.

import { useCallback } from 'react';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore, type QueryStore } from '../../context/DataContext';
import type { MailScope } from '../../api/types';
import { useQuery } from '../useQuery';

// --- Inbox -------------------------------------------------------------------------------------------------------

/**
 * A folder's cache key. The inbox and the sent folder unfiltered keep their old keys; every other list (messages area:
 * unread, starred, archived, and any filtered list) is `conversations:<scope>|<filter>`, apart from the badge's
 * `conversations:unread`. All start with `conversations:`, which is what Messages reloads after a change.
 */
export const conversationsKey = (scope: MailScope, filter: readonly string[] = []) =>
  (scope === 'inbox' || scope === 'sent') && !filter.length ? `conversations:${scope}` : `conversations:${scope}|${filter.join(',')}`;

/** How many pages of each folder Messages has asked for (one, until older conversations are loaded), per store. */
const mailPages = new WeakMap<QueryStore, Map<string, number>>();
const pagesOf = (store: QueryStore, key: string) => mailPages.get(store)?.get(key) ?? 1;

/**
 * A folder, its first page of 50 until older conversations are asked for (`useLoadOlderConversations`); the list is
 * marked `more` (isCut) while Canvas has older ones. A reload reads as many pages as are shown.
 */
export function useConversations(scope: MailScope, filter: readonly string[] = [], enabled = true) {
  const api = useApi();
  const store = useQueryStore();
  const key = conversationsKey(scope, filter);
  // Disabled (a folder that is not shown): one shared empty key, no request.
  return useQuery(enabled ? key : 'conversations-off', async () => (enabled ? api.getConversations(scope, filter, pagesOf(store, key)) : []));
}

/** The inbox's "Submission comments" (token mode, as its folder is). */
export function useCommentThreads() {
  const api = useApi();
  const { user } = useAuth();
  const id = user ? Number(user.id) : null;
  return useQuery(id !== null ? 'commentThreads' : 'commentThreads:none', async () => (id !== null ? api.getCommentThreads(id) : []));
}

/** One more page of each of these folders (keys from conversationsKey); what is shown stays until it arrives. */
export function useLoadOlderConversations() {
  const store = useQueryStore();
  return useCallback(
    (keys: readonly string[]) => {
      let pages = mailPages.get(store);
      if (!pages) mailPages.set(store, (pages = new Map()));
      for (const key of keys) pages.set(key, pagesOf(store, key) + 1);
      store.refreshMatching((key) => keys.includes(key));
    },
    [store],
  );
}

export function useConversation(id: number) {
  const api = useApi();
  return useQuery(`conversation:${id}`, () => api.getConversation(id));
}

export function useUnreadCount() {
  const api = useApi();
  return useQuery('conversations:unread', api.getUnreadCount);
}

/** Everyone in a course, for its People tab (teachers first). */
export function useCoursePeople(courseId: number, everyone = false) {
  const api = useApi();
  return useQuery(`people:${courseId}${everyone ? ':everyone' : ''}`, () => api.getCoursePeople(courseId, everyone));
}

/** Canvas's own search of a course's students (token mode; the People tab once its list was cut short). */
export function useCoursePeopleSearch(courseId: number, term: string, enabled = true) {
  const api = useApi();
  const q = term.trim().toLowerCase();
  const on = enabled && q.length >= 2;
  return useQuery(on ? `people-search:${courseId}:${q}` : 'people-search:none', async () => (on ? api.searchCoursePeople(courseId, q) : null));
}
