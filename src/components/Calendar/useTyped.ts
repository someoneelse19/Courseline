import { useCallback, useRef, type FormEvent } from 'react';
import { discardFirst } from '../Question';

/**
 * Whether a form inside an element has something typed in it, so that it is not closed by a stray click. Put `onInput`
 * on the element. A form that has gone (saved, or cancelled) no longer counts. `leave` asks before that is lost, and tells
 * the form (`reset`) once it is discarded, so that it does not keep it (`useUnsaved`). It does nothing while the form is
 * being saved (`inert`): it would be gone before the question is answered.
 */
export function useTyped(): { onInput: (e: FormEvent<HTMLElement>) => void; typed: () => boolean; leave: (then: () => void) => void } {
  const form = useRef<Element | null>(null);
  const onInput = useCallback((e: FormEvent<HTMLElement>) => {
    form.current = (e.target as Element).closest('form');
  }, []);
  const typed = useCallback(() => !!form.current?.isConnected, []);
  const leave = useCallback(
    (then: () => void) => {
      if (typed() && form.current?.hasAttribute('inert')) return;
      discardFirst(typed(), () => {
        form.current?.dispatchEvent(new Event('reset', { bubbles: true }));
        then();
      });
    },
    [typed],
  );
  return { onInput, typed, leave };
}
