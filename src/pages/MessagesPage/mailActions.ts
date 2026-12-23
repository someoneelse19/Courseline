import type { Conversation, MailScope } from '../../api/types';
import { isCut, withMore } from '../../api/cutList';
import { useApi } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { actionChange, applyAction, listAfterAction, unreadDelta, type ConversationAction } from '../../lib/messages';

// Messages: what a change the app makes does to the cached lists and threads.

/**
 * After sending or a thread action: the lists and the thread load again (in place, the old copy stays until the new
 * one arrives). Every folder, filtered list and the unread badge: reloaded if shown, each to as many pages as it
 * shows, else stale until it is. Only what is shown is read again, never the whole mailbox.
 */
export function useMailRefresh() {
  const store = useQueryStore();
  const api = useApi();
  return (conversationId?: number) => {
    store.refreshStartingWith('conversations:');
    if (conversationId) store.load(`conversation:${conversationId}`, () => api.getConversation(conversationId), true);
  };
}

/** Shows an action in every loaded list, the unread badge and the thread at once, before Canvas has it. */
export function useActionShown() {
  const store = useQueryStore();
  return (c: Conversation, action: ConversationAction) => {
    const id = Number(c.id);
    for (const key of store.keysStartingWith('conversations:')) {
      if (key === 'conversations:unread') store.update<number>(key, (n) => Math.max(0, n + unreadDelta(c, action)));
      else store.update<Conversation[]>(key, (list) => withMore(listAfterAction(list, key.slice('conversations:'.length).split('|')[0] as MailScope, id, action), isCut(list)));
    }
    store.update<Conversation>(`conversation:${id}`, (conv) => applyAction(conv, action) ?? conv);
  };
}

/**
 * A thread action (star, archive, mark unread, delete): every loaded list, the unread badge and the thread change at
 * once, then Canvas is told and the lists reload. Marking unread never reloads the thread, since reading a thread
 * marks it read again.
 */
export function useConversationAction() {
  const api = useApi();
  const refresh = useMailRefresh();
  const show = useActionShown();
  return async (c: Conversation, action: ConversationAction) => {
    const id = Number(c.id);
    show(c, action);
    const change = actionChange(action);
    try {
      await (change ? api.updateConversation(id, change) : api.deleteConversation(id));
    } finally {
      refresh(action === 'unread' || action === 'delete' ? undefined : id);
    }
  };
}
