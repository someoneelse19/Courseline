import { useCallback, useRef, type FormEvent } from 'react';

/**
 * Whether a form inside an element has something typed in it, so that it is not closed by a stray click. Put `onInput`
 * on the element. A form that has gone (saved, or cancelled) no longer counts.
 */
export function useTyped(): { onInput: (e: FormEvent<HTMLElement>) => void; typed: () => boolean } {
  const form = useRef<Element | null>(null);
  const onInput = useCallback((e: FormEvent<HTMLElement>) => {
    form.current = (e.target as Element).closest('form');
  }, []);
  const typed = useCallback(() => !!form.current?.isConnected, []);
  return { onInput, typed };
}
