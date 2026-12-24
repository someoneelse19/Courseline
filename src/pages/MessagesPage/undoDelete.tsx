import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Conversation } from '../../api/types';
import { buttonClass } from '../../components/ui';
import { t } from '../../i18n';
import { useConversationAction } from './mailActions';

// Deleting a conversation, with a moment to undo it. Canvas cannot bring a deleted conversation back, so it is only
// told once that moment is over; until then the lists just leave the conversation out (`useBeingDeleted`). Leaving
// Messages, closing the page or deleting another one ends the moment early: what was deleted is deleted.

/** How long Undo is offered, in ms. */
const UNDO_FOR = 5000;

const DeleteContext = createContext<{ hidden: ReadonlySet<number>; remove: (c: Conversation) => void }>({ hidden: new Set(), remove: () => {} });

/** Delete a conversation, from wherever it is asked. */
export const useDeleteWithUndo = () => useContext(DeleteContext).remove;
/** The conversations deleted here that Canvas may still list. */
export const useBeingDeleted = () => useContext(DeleteContext).hidden;

export function DeleteWithUndo({ children }: { children: ReactNode }) {
  const act = useConversationAction();
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  const [toast, setToast] = useState<'undo' | { error: string } | null>(null);
  const waiting = useRef<{ c: Conversation; timer: number } | null>(null);
  const here = useRef(true);

  const hide = useCallback((c: Conversation, on: boolean) => {
    setHidden((was) => {
      const next = new Set(was);
      if (on) next.add(Number(c.id));
      else next.delete(Number(c.id));
      return next;
    });
  }, []);

  /** The moment is over: Canvas deletes it. A refusal brings it back to the list and says why. */
  const send = useRef<(c: Conversation) => void>(() => {});
  send.current = (c) => {
    act(c, 'delete')
      .catch((e) => setToast({ error: (e as Error).message }))
      .finally(() => hide(c, false));
  };

  const finish = useCallback(() => {
    const was = waiting.current;
    if (!was) return;
    window.clearTimeout(was.timer);
    waiting.current = null;
    setToast(null);
    send.current(was.c);
  }, []);

  const wait = useCallback(() => {
    if (!waiting.current) return;
    window.clearTimeout(waiting.current.timer);
    waiting.current.timer = window.setTimeout(finish, UNDO_FOR);
  }, [finish]);
  const hold = () => window.clearTimeout(waiting.current?.timer);

  const remove = useCallback(
    (c: Conversation) => {
      finish();
      if (!here.current) return send.current(c);
      waiting.current = { c, timer: 0 };
      hide(c, true);
      setToast('undo');
      wait();
    },
    [finish, hide, wait],
  );

  const undo = () => {
    const was = waiting.current;
    if (!was) return;
    window.clearTimeout(was.timer);
    waiting.current = null;
    hide(was.c, false);
    setToast(null);
  };

  useEffect(() => {
    here.current = true;
    window.addEventListener('pagehide', finish);
    return () => {
      here.current = false;
      window.removeEventListener('pagehide', finish);
      finish();
    };
  }, [finish]);

  return (
    <DeleteContext.Provider value={{ hidden, remove }}>
      {children}
      {/* Always there, so a screen reader hears what appears in it. */}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(1.5rem+var(--safe-bottom))] z-40 flex justify-center px-4">
        {toast && (
          // Pointed at or focused, it waits: five seconds may be too short to reach it.
          <div onPointerEnter={hold} onPointerLeave={wait} onFocus={hold} onBlur={wait} className="pointer-events-auto flex items-center gap-3 rounded-lg border border-edge bg-surface py-2 pl-4 pr-2 text-sm shadow-lg">
            {toast === 'undo' ? (
              <>
                <span>{t('Conversation deleted')}</span>
                <button type="button" onClick={undo} className={buttonClass('secondary', 'sm')}>
                  {t('Undo')}
                </button>
              </>
            ) : (
              <>
                <span className="text-red-700 dark:text-red-300">{t('Not deleted: {error}', { error: toast.error })}</span>
                <button type="button" onClick={() => setToast(null)} className={buttonClass('secondary', 'sm')}>
                  {t('Close')}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </DeleteContext.Provider>
  );
}
