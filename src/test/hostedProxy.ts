import { vi } from 'vitest';
// @ts-expect-error: plain JavaScript, pasted as it is into Cloudflare
import worker from '../../proxy/worker.js';
import { json, type Call, type Handler } from './fakeFetch';

// The browser, the hosted proxy (the real proxy/worker.js) and a fake Canvas behind it, in place of `fetch`: the app's
// requests go to the proxy, the proxy's own to the fake Canvas. The browser's part is what matters here: it keeps the
// cookie, sends it only when asked to, and withholds answers the page may not read.

export const PROXY = 'https://api.courseline.app';
export const SCHOOL = 'https://school.instructure.com';
const PAGE = 'https://courseline.app';

/** 32 bytes in base64, made here: no key of anything real. */
export const testKey = (fill: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));

export interface Asked {
  method: string;
  url: URL;
  headers: Headers;
  body: string;
}

export interface Hosted {
  env: { TOKEN_KEY?: string; TOKEN_KEY_OLD?: string };
  /** What the browser keeps for the proxy, by name. */
  jar: Map<string, string>;
  /** The same as it is sent, or null. */
  readonly cookie: string | null;
  /** The browser keeps no new cookie of the proxy's. */
  refusesCookies: boolean;
  /** No connection from the page to the proxy. */
  offline: boolean;
  /** The proxy does not answer, while everything else does. */
  serverDown: boolean;
  /** The proxy as it was before sessions. */
  oldWorker: boolean;
  /** The proxy answers this instead (a Cloudflare error, say). */
  broken: ((path: string, method: string) => Response | undefined) | null;
  /** What the page asked the proxy. */
  asked: (Asked & { status: number })[];
  /** What the proxy asked Canvas. */
  canvas: Asked[];
}

export function installHosted(...handlers: Handler[]): Hosted {
  const h: Hosted = { env: { TOKEN_KEY: testKey(7) }, jar: new Map(), get cookie() { return this.jar.size ? [...this.jar].map((c) => c.join('=')).join('; ') : null; }, refusesCookies: false, offline: false, serverDown: false, oldWorker: false, broken: null, asked: [], canvas: [] };

  const fromPage = async (url: URL, init: RequestInit = {}): Promise<Response> => {
    if (h.offline || h.serverDown) throw new TypeError('Failed to fetch');
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const headers = new Headers(init.headers);
    const withCookies = init.credentials === 'include';
    const method = init.method ?? 'GET';
    headers.set('Origin', PAGE);
    if (init.body instanceof FormData) headers.delete('Content-Type');
    const request = new Request(url, { method, headers, body: init.body as BodyInit });
    if (withCookies && h.cookie) request.headers.set('Cookie', h.cookie);
    const kept = request.clone();
    // An older proxy: no word of sessions in its CORS answers, so the browser keeps such answers from the page.
    if (h.oldWorker && (withCookies || headers.has('X-Courseline-Session'))) throw new TypeError('Failed to fetch');
    const res: Response =
      h.broken?.(url.pathname, method) ?? (h.oldWorker && url.pathname === '/session' ? new Response('Use /<canvas-host>/<path>.', { status: 404 }) : await worker.fetch(request, h.env));
    for (const set of withCookies ? res.headers.getSetCookie() : []) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(set)!;
      if (/Max-Age=0/.test(set)) h.jar.delete(name);
      else if (!h.refusesCookies) h.jar.set(name, value);
    }
    h.asked.push({ method, url, headers: kept.headers, body: method === 'GET' ? '' : await kept.text(), status: res.status });
    if (withCookies && res.headers.get('Access-Control-Allow-Origin') !== PAGE) throw new TypeError('Failed to fetch');
    return res;
  };

  const atCanvas = async (url: URL, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    const body = init.body ? await new Response(init.body).text() : '';
    h.canvas.push({ method: init.method ?? 'GET', url, headers, body });
    const call: Call = { url, init, headers: Object.fromEntries(headers) };
    let res: Response | undefined;
    for (const handler of handlers) if ((res = await handler(call))) break;
    res ??= json({ errors: [{ message: 'The specified resource does not exist.' }] }, { status: 404 });
    res.headers.set('X-Request-Context-Id', 'test');
    return res;
  };

  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    if (typeof location !== 'undefined' && url.origin === location.origin) {
      if (h.offline) throw new TypeError('Failed to fetch');
      return new Response(null); // the site the app was opened from
    }
    if (url.origin !== PROXY) return atCanvas(url, init);
    // A request that is called off fails there and then, whatever becomes of it at the other end.
    const calledOff = new Promise<never>((_, no) => init?.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError')), { once: true }));
    return Promise.race([fromPage(url, init), calledOff]);
  });
  return h;
}
