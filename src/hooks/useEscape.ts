// Escape closes only what is on top: of the dialogs, sheets and popovers open over each other, the last one opened.
import { useEffect, useRef } from 'react';

const layers: { current: () => void }[] = [];
const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape') layers.at(-1)?.current();
};

/** `close` runs on Escape while the component is shown (and `on`), unless another one was opened over it. */
export function useEscape(close: () => void, on = true) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!on) return;
    if (!layers.length) document.addEventListener('keydown', onKey);
    layers.push(latest);
    return () => {
      layers.splice(layers.indexOf(latest), 1);
      if (!layers.length) document.removeEventListener('keydown', onKey);
    };
  }, [on]);
}
