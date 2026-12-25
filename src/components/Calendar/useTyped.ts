import { useCallback, useRef, type FormEvent, type RefObject } from 'react';
import { discardFirst } from '../Question';

/**
 * Whether a form inside `box` has something typed in it, so that it is not closed by a stray click. Put `onInput` on the
 * element. A form that has gone (saved, or cancelled) no longer counts. One marked `data-typed` counts too, typed in here
 * or not: its text may have come back from before (`useUnsaved`), and it may be on a tab that is not showing. `leave` asks
 * before that is lost, and tells the forms (`reset`) once it is discarded, so that they do not keep it. It does nothing
 * while a form is being saved (`inert`): it would be gone before the question is answered.
 */
export function useTyped(box?: RefObject<HTMLElement | null>): { onInput: (e: FormEvent<HTMLElement>) => void; typed: () => boolean; leave: (then: () => void) => void } {
  const form = useRef<Element | null>(null);
  const onInput = useCallback((e: FormEvent<HTMLElement>) => {
    form.current = (e.target as Element).closest('form');
  }, []);
  const forms = useCallback(() => {
    const all = new Set<Element>(box?.current?.querySelectorAll('form[data-typed]'));
    if (form.current?.isConnected) all.add(form.current);
    return [...all];
  }, [box]);
  const typed = useCallback(() => forms().length > 0, [forms]);
  const leave = useCallback(
    (then: () => void) => {
      if (forms().some((f) => f.hasAttribute('inert'))) return;
      discardFirst(typed(), () => {
        for (const f of forms()) f.dispatchEvent(new Event('reset', { bubbles: true }));
        then();
      });
    },
    [forms, typed],
  );
  return { onInput, typed, leave };
}
