import { act as reactAct } from 'react';
import { it as vitestIt } from 'vitest';

// A test that runs out of time is reported, but its body goes on: it would click in the next test's page, and its `act`
// would overlap the next one's. React counts the `act`s that are open; after an overlap the count never gets back to 0,
// and nothing is drawn any more, so every test after it in the file fails too. For files whose tests are long enough to
// run out of time on a busy computer: take `it` and `act` from here, and wait for `bodyEnded()` first in `afterEach`.

let body: Promise<unknown> = Promise.resolve();
let over = false;
const realTimeout = setTimeout; // the tests replace it

const tracked =
  <A extends unknown[]>(run: (...args: A) => unknown) =>
  (...args: A) => {
    const running = (async () => run(...args))();
    body = running.catch(() => {}); // the test itself says why it failed
    return running;
  };

type Run = (...args: never[]) => unknown;
/** Vitest's `it`, `it.each` and `it.fails`, which `bodyEnded` waits for. */
export const it = Object.assign((name: string, run: Run, limit?: number) => vitestIt(name, tracked(run) as () => Promise<unknown>, limit), {
  each: (rows: readonly unknown[]) => (name: string, run: Run, limit?: number) => vitestIt.each(rows as unknown[])(name, tracked(run) as never, limit),
  fails: (name: string, run: Run, limit?: number) => vitestIt.fails(name, tracked(run) as () => Promise<unknown>, limit),
}) as unknown as typeof vitestIt;

/** React's `act`. Once its test is over it throws, which ends a body that goes on. */
export const act = ((run: () => unknown) => {
  if (over) throw new Error('This test is over.');
  return reactAct(run as () => void);
}) as typeof reactAct;

/** Resolves when the test's body has really ended, at once unless it ran out of time. */
export async function bodyEnded(limit = 20_000): Promise<void> {
  over = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<true>((resolve) => (timer = realTimeout(() => resolve(true), limit)));
  const stuck = await Promise.race([body, late]);
  clearTimeout(timer);
  over = false;
  if (stuck === true) throw new Error('This test goes on after its end: the ones after it in this file may fail because of it.');
}
