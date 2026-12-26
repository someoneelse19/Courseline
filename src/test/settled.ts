import { vi } from 'vitest';

// Waiting in tests of the whole app until it has nothing left to load. How long that takes depends on the computer, so
// never wait a fixed time for it.

/** The requests on their way. Each test its own: one may still have some when the next begins. */
let asking = new Set<{ name: string }>();

/** Counts the requests from here on. Call it in `beforeEach`, after `fetch` is replaced; a test may replace it once more. */
export function watchRequests(): void {
  const real = globalThis.fetch;
  const mine = (asking = new Set());
  vi.stubGlobal('fetch', async (...of: Parameters<typeof fetch>) => {
    const request = { name: `${of[1]?.method ?? 'GET'} ${new URL(of[0] instanceof Request ? of[0].url : String(of[0]), location.href).pathname}` };
    mine.add(request);
    try {
      return await real(...of);
    } finally {
      mine.delete(request);
    }
  });
}

/**
 * Until no request is on its way and `loading` (what else the page still waits for) is empty, seen twice in a row. Fails,
 * naming what is left, if that never comes. `pause` waits that many ms in the file's own `act`. Give the file a
 * `testTimeout` of 30 s, or a test runs out of time before this says why.
 */
export async function settled(pause: (ms: number) => Promise<unknown>, loading: () => string[]): Promise<void> {
  await pause(40);
  let left: string[] = [];
  for (let i = 0, quiet = 0; i < 400; i++) {
    left = [...[...asking].map((r) => r.name), ...loading()];
    quiet = left.length ? 0 : quiet + 1;
    await pause(20);
    if (quiet === 2) return;
  }
  throw new Error(`Still loading: ${left.join(', ') || 'on and off'}. The page says: ${document.body.textContent}`);
}
