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

const lastChange = new Map<number, Promise<unknown>>();
/**
 * Sends a change to a conversation's state once the one before it has ended, whether it worked or not: "read" (sent when it
 * opens) reaching Canvas after "archived" would put it back in the inbox. `reload` runs after the last one only: before
 * that, Canvas's lists do not have what is still waiting, and the screen already does.
 */
export async function inTurn(id: number, send: () => Promise<unknown>, reload: () => void): Promise<void> {
  const mine = lastChange.get(id)?.then(send, send) ?? send();
  lastChange.set(id, mine);
  try {
    await mine;
  } finally {
    if (lastChange.get(id) === mine) {
      lastChange.delete(id);
      reload();
    }
  }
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
    if (change) return inTurn(id, () => api.updateConversation(id, change), () => refresh(action === 'unread' ? undefined : id));
    // Never waits: it may be sent as the page closes.
    await api.deleteConversation(id).finally(() => refresh());
  };
}
