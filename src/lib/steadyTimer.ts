// Timers that keep their time in a tab in the background. After some minutes there a browser runs a page's own timers
// about once a minute; a worker's are left alone. (A phone stops the whole page: nothing helps there.)

let worker: Worker | null | undefined;
let count = 0;
const due = new Map<number, () => void>();

function clock(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const code = 'onmessage=(e)=>setTimeout(()=>postMessage(e.data[0]),e.data[1])';
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = (e: MessageEvent<number>) => due.get(e.data)?.();
  } catch {
    worker = null; // no workers here
  }
  return worker;
}

/** `setTimeout` that is on time in the background too. Returns what cancels it. */
export function steadyTimeout(run: () => void, ms: number): () => void {
  const id = ++count;
  const cancel = () => {
    due.delete(id);
    clearTimeout(own);
  };
  const go = () => {
    cancel();
    run();
  };
  // The page's own timer as well: whichever is first, so a worker that is blocked or fails costs nothing.
  const own = setTimeout(go, ms);
  due.set(id, go);
  clock()?.postMessage([id, ms]);
  return cancel;
}

/**
 * Milliseconds since the page opened, by a clock that only runs on: the computer's own (`Date.now`) jumps when it is set.
 * This one may stand still while the computer sleeps.
 */
export const passed = () => performance.now();
