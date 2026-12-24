// The question on screen now (components/Question.tsx), for what has to take it away. On its own, so that TrailContext
// can use it without importing the components.

let sayNo: (() => void) | null = null;

/** Says no to it, if there is one. A moment later: a React root cannot go while React is drawing another. */
export const dropQuestion = () => {
  const no = sayNo;
  if (no) queueMicrotask(no);
};

/** `no` is how to say no to the question that opens. Returns what to call once it is answered. */
export function questionOpened(no: () => void): () => void {
  sayNo = no;
  window.addEventListener('popstate', dropQuestion);
  return () => {
    if (sayNo !== no) return;
    sayNo = null;
    window.removeEventListener('popstate', dropQuestion);
  };
}
