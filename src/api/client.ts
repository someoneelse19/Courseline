// Low-level Canvas HTTP client: auth header, query building, pagination, errors.
// Knows nothing about specific endpoints — see canvas/ for those.

import { t } from '../i18n';
import { withMore, type CutList } from './cutList';
import { explained, noAnswer } from './noAnswer';
import { endOf, serverProblem, SESSION_HEADER, type SessionEnd } from './session';
import { tokenVerdict } from './tokenVerdict';

export type ErrorKind =
  | 'unauthorized' // bad/expired/revoked token
  | 'forbidden' // valid token, not allowed to see this resource
  | 'rate_limit'
  | 'not_found'
  | 'network' // fetch itself failed: offline, DNS, or CORS
  | 'hidden' // extension mode: not in the course's Canvas menu, so no Canvas page loads it (a token can show it)
  | 'server'
  | 'unknown';

export class CanvasApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public kind: ErrorKind,
    /** No answer came (noAnswer.ts): it failed or was too slow, or `connected`: the student's connection is not why. */
    public reach?: 'failed' | 'late' | 'connected',
  ) {
    super(message);
    this.name = 'CanvasApiError';
  }
}

type ParamValue = string | number | boolean | undefined | string[];
export type Params = Record<string, ParamValue>;

export interface ClientConfig {
  baseUrl: string; // e.g. https://myschool.instructure.com
  /** The token, where the app itself holds it. */
  token?: string;
  /** Or the number of the session whose token the hosted proxy keeps in its cookie (api/session.ts). */
  session?: string;
  /** If set, requests go to this same-origin prefix (Vite dev proxy) instead of baseUrl. */
  proxyPrefix?: string;
  /**
   * Called when Canvas rejects the token (not on every 401) so the app can drop it and show login, with the reason.
   * `ended`: it is the session that is gone, not the token that was rejected. `by`: the session that request was signed
   * with, if any: the client may have gone on with another since (`sessionSince`).
   */
  onUnauthorized?: (reason: string, ended?: SessionEnd, by?: string) => void;
  /**
   * Asked when the hosted proxy says that this session (`gone`) is over: another sign-in of the same student to go on with,
   * or null. The request is then made once more, whatever it does: that answer is the proxy's own, given instead of
   * asking Canvas, so nothing can happen twice.
   */
  sessionSince?: (gone: string) => Promise<{ session: string } | { token: string } | null>;
}

/**
 * Accepts "myschool.instructure.com", "https://x.com/", or any page's address there ("https://x.com/courses/1") and
 * returns the site's own address.
 * The token travels in every request, so a plain http:// address is upgraded to https:// (Canvas is always https).
 * Only localhost keeps http, for local mocks and tests.
 */
export function normalizeBaseUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  if (/^http:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url)) url = url.replace(/^http:/i, 'https:');
  try {
    return new URL(url).origin;
  } catch {
    return url; // no address: whoever uses it says so
  }
}

/**
 * The prefix for the hosted Canvas proxy (proxy/worker.js, e.g. https://api.courseline.app): requests for
 * https://school.instructure.com/api/v1/... go to https://api.courseline.app/school.instructure.com/api/v1/...
 */
export function hostedProxyPrefix(baseUrl: string, proxyUrl: string): string {
  return `${proxyUrl.trim().replace(/\/+$/, '')}/${new URL(normalizeBaseUrl(baseUrl)).host}`;
}

/** Is `url` on the Canvas address itself (where the token may go)? */
export function isCanvasOrigin(url: string, baseUrl: string): boolean {
  try {
    return new URL(url).origin === new URL(normalizeBaseUrl(baseUrl)).origin;
  } catch {
    return false;
  }
}

function buildQuery(params: Params = {}): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      // QUIRK: Canvas array params use PHP/Rails-style brackets: include[]=a&include[]=b.
      // Pass `include: ['a','b']` here and we add the `[]` for you.
      value.forEach((v) => qs.append(`${key}[]`, v));
    } else {
      qs.append(key, String(value));
    }
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

// QUIRK: Canvas pagination lives in the `Link` response header, not the body:
//   <https://x.instructure.com/api/v1/courses?page=bookmark:abc&per_page=100>; rel="next", ...
// The page token is opaque ("bookmark:..." or a number) — always follow the
// `next` URL verbatim, never build page=2 yourself. Absence of rel="next" = done.
function parseNextLink(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(',')) {
    const match = part.match(/<([^>]+)>;\s*rel="next"/);
    if (match) return match[1];
  }
  return null;
}

/** `tokenRejected`: asks Canvas whether the token is still good, for a 401 that does not say. */
export async function toApiError(res: Response, tokenRejected: () => Promise<boolean>, signedIn = false): Promise<CanvasApiError> {
  // The hosted proxy speaking for itself: the cookie with the token is gone, or the proxy cannot open any at the moment.
  const end = endOf(res);
  if (end === 'off') return new CanvasApiError(t('Courseline’s server cannot be used right now. Try again shortly.'), res.status, 'server');
  if (end) return new CanvasApiError(t('This browser no longer has your sign-in. Sign in again with your token.'), 401, 'unauthorized');
  // Canvas error bodies look like {"errors":[{"message":"..."}]} or {"message":"..."}, but rate-limit
  // responses are plain text, so be defensive.
  const text = await res.text().catch(() => '');
  const problem = serverProblem(res, text, signedIn);
  if (problem) return new CanvasApiError(problem, res.status, res.status === 403 ? 'forbidden' : res.status >= 500 ? 'server' : 'unknown');
  let detail = /^\s*</.test(text) ? '' : text; // a whole web page says nothing in a line
  try {
    const answer = JSON.parse(text);
    detail = answer?.errors?.[0]?.message ?? answer?.message ?? text;
  } catch {
    /* not JSON */
  }

  // QUIRK: rate limiting is signalled with 403 (body "403 Forbidden (Rate Limit
  // Exceeded)"), not 429 — so you must read the body to tell it from a real 403.
  if (res.status === 429 || (res.status === 403 && /rate limit/i.test(detail))) {
    return new CanvasApiError(t('Canvas rate limit hit. Wait a few seconds and retry.'), res.status, 'rate_limit');
  }
  // QUIRK: Canvas uses 401 for BOTH a bad token and "you may not access this" (a hidden tab, a quiz's hidden results).
  // Only the first means we should log out, so where the answer does not say which (tokenVerdict.ts), Canvas is asked.
  if (res.status === 401) {
    const verdict = tokenVerdict(text);
    if (verdict === 'rejected' || (verdict !== 'known' && (await tokenRejected()))) {
      return new CanvasApiError(t('Canvas rejected the token (invalid, expired, or revoked).'), 401, 'unauthorized');
    }
    return new CanvasApiError(detail || t('You do not have permission to view this.'), 401, 'forbidden');
  }
  if (res.status === 403) {
    return new CanvasApiError(detail || t('You do not have permission to view this.'), 403, 'forbidden');
  }
  if (res.status === 404) {
    return new CanvasApiError(detail || t('Not found.'), 404, 'not_found');
  }
  if (res.status >= 500) {
    return new CanvasApiError(t('Canvas had a server error. Try again shortly.'), res.status, 'server');
  }
  return new CanvasApiError(detail || t('Request failed ({status}).', { status: res.status }), res.status, 'unknown');
}

/**
 * Where to fetch a Canvas-hosted URL from: Canvas-origin URLs are re-rooted on `origin` (the real
 * Canvas address, or the dev proxy prefix, which isn't a valid URL base by itself); anything else
 * is fetched as is.
 */
export function downloadTarget(url: string, baseUrl: string, origin: string): string {
  const canvas = new URL(normalizeBaseUrl(baseUrl));
  const u = new URL(url, canvas);
  return u.origin === canvas.origin ? `${origin}${u.pathname}${u.search}` : u.href;
}

/** What Canvas returns once an upload is confirmed (only the field we need). */
export interface UploadedFile {
  id: number;
  display_name?: string;
  /** The file's verifier: with it the file's address works without a session (what Canvas's editor embeds). */
  uuid?: string;
  url?: string;
  'content-type'?: string;
}

export function createClient({ baseUrl, token, session, proxyPrefix, onUnauthorized, sessionSince }: ClientConfig) {
  const canvasBase = normalizeBaseUrl(baseUrl);
  const origin = proxyPrefix ?? canvasBase;
  const apiRoot = `${origin}/api/v1`;
  const hosted = /^https?:/.test(proxyPrefix ?? ''); // not the dev proxy, which is a path of this site
  // Never Canvas's own cookies: the token signs each request. With a session it is in the hosted proxy's cookie, which
  // goes only there.
  const signedBy = (by: { session?: string; token?: string }): { auth: Record<string, string>; credentials: RequestCredentials } =>
    by.session ? { auth: { [SESSION_HEADER]: by.session }, credentials: 'include' } : { auth: { Authorization: `Bearer ${by.token}` }, credentials: 'omit' };
  let signed = signedBy({ session, token });

  /**
   * Asks Canvas for the student themself, which takes no more than a good token. True only if Canvas says no to that: with
   * no connection, a server error or the rate limit the token counts as good. One question for all the 401s of a moment:
   * its answer holds for every request sent (`sent`) before it came.
   */
  let asking: Promise<boolean> | null = null;
  let goodAt = -Infinity;
  const ask = async () => {
    const { auth, credentials } = signed;
    try {
      const res = await fetch(`${apiRoot}/users/self`, { headers: { ...auth, Accept: 'application/json' }, credentials });
      if (res.status === 401 && ['rejected', 'unclear'].includes(tokenVerdict(await res.text()))) return true;
    } catch {
      /* no answer */
    }
    goodAt = performance.now();
    return false;
  };
  const tokenRejected = async (sent: number) => goodAt < sent && (asking ??= ask().finally(() => (asking = null)));

  async function fetchUrl(url: string, init?: RequestInit, again = false): Promise<Response> {
    const sent = performance.now();
    const { auth, credentials } = signed;
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { ...auth, Accept: 'application/json', ...init?.headers },
        credentials,
      });
    } catch {
      // fetch() rejects (with no useful message) on offline, DNS failure AND CORS blocks.
      if (hosted) throw await explained(noAnswer());
      if (!import.meta.env.DEV || proxyPrefix) throw noAnswer();
      throw new CanvasApiError('Could not reach Canvas. Check the base URL and your connection. If the console mentions CORS, enable VITE_USE_DEV_PROXY (see README).', 0, 'network');
    }

    // Canvas uses a leaky-bucket rate limiter. Remaining quota is reported on every
    // response (starts around 700; each request costs some, and it refills over time).
    const remaining = Number(res.headers.get('X-Rate-Limit-Remaining'));
    if (res.headers.has('X-Rate-Limit-Remaining') && remaining < 100) {
      console.warn(`[canvas] rate-limit bucket low: ${remaining} remaining`);
    }

    if (!res.ok) {
      const end = endOf(res);
      if (end && end !== 'off' && !again && sessionSince) {
        const since = await sessionSince(auth[SESSION_HEADER]);
        if (since) {
          signed = signedBy(since);
          return fetchUrl(url, init, true);
        }
      }
      const err = await toApiError(res, () => tokenRejected(sent), SESSION_HEADER in auth);
      if (err.kind === 'unauthorized') onUnauthorized?.(err.message, endOf(res) ?? undefined, auth[SESSION_HEADER]);
      throw err;
    }
    return res;
  }

  /** GET a single JSON resource (or a single page of a list). */
  async function get<T>(path: string, params?: Params): Promise<T> {
    const res = await fetchUrl(`${apiRoot}${path}${buildQuery(params)}`);
    return res.json() as Promise<T>;
  }

  /**
   * Write to Canvas (JSON body). Canvas accepts nested JSON like {comment:{text_comment}} for its form-style params.
   * A FormData body goes as it is, for the few endpoints that take a file in the request itself.
   */
  async function send<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, options: { keepalive?: boolean } = {}): Promise<T> {
    const res = await fetchUrl(`${apiRoot}${path}`, {
      ...options,
      method,
      headers: body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
    });
    // Some writes answer 204 with no body (marking things read).
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /**
   * A GraphQL query (Canvas's /api/graphql, same token). Some data is only there: the read state of the student's
   * submissions, which REST can give only by marking them read. Errors in the answer reject like a failed request, unless
   * `partial` is set: Canvas then answers with the data it could resolve and lists the rest in `errors` (one course it
   * will not say about, say), so the data is returned as it is.
   */
  async function graphql<T>(query: string, variables: Record<string, unknown> = {}, options: { partial?: boolean } = {}): Promise<T> {
    const res = await fetchUrl(`${origin}/api/graphql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const answer = (await res.json()) as { data?: T; errors?: { message?: string }[] };
    if (answer.data && options.partial) return answer.data;
    if (answer.errors?.length || !answer.data) throw new CanvasApiError(answer.errors?.[0]?.message ?? t('Canvas sent no data.'), res.status, 'unknown');
    return answer.data;
  }

  /** GET a list endpoint and follow every `next` page. Use per_page=100 (Canvas's max). */
  async function getAll<T>(path: string, params?: Params): Promise<CutList<T>> {
    // 50 pages: a safety valve against runaway loops. A list cut there says so (isCut), so a screen can tell.
    const { items, more } = await getUpTo<T>(path, params, Infinity, 50);
    return withMore(items, more);
  }

  /**
   * One page of a list: the first (`path`, with `params`), or the one at a `next` address an earlier page gave. `next`:
   * the page after it, re-rooted on `origin` (as getUpTo does), null at the end. For a list read a page at a time over
   * a long while (Canvas's history). A `next` that is not on `origin` is refused, so the token goes nowhere else.
   */
  async function getPage<T>(path: string, params?: Params, next?: string): Promise<{ items: T[]; next: string | null }> {
    if (next !== undefined && !next.startsWith(`${apiRoot}/`)) throw new CanvasApiError('Not a Canvas address.', 0, 'unknown');
    const res: Response = await fetchUrl(next ?? `${apiRoot}${path}${buildQuery({ per_page: 100, ...params })}`);
    const items = (await res.json()) as T[];
    const link = parseNextLink(res.headers.get('Link'));
    const nextUrl = link ? new URL(link, canvasBase) : null;
    return { items, next: nextUrl ? `${origin}${nextUrl.pathname}${nextUrl.search}` : null };
  }

  /**
   * Like getAll, but stops once `max` items are in (rounded up to a whole page), or after `maxPages` pages. `more`:
   * Canvas had another page. For lists that can be huge (a university-wide course's class list).
   */
  async function getUpTo<T>(path: string, params: Params | undefined, max: number, maxPages = 1000): Promise<{ items: T[]; more: boolean }> {
    const items: T[] = [];
    let url: string | null = `${apiRoot}${path}${buildQuery({ per_page: 100, ...params })}`;

    for (let page = 0; url && items.length < max && page < maxPages; page++) {
      const res: Response = await fetchUrl(url);
      items.push(...((await res.json()) as T[]));

      const next = parseNextLink(res.headers.get('Link'));
      // The `next` URL is absolute and points at the real Canvas host. Re-root it on `origin`, so it still goes
      // through the dev proxy when that is enabled, and so the token is never sent wherever a header points.
      const nextUrl = next ? new URL(next, canvasBase) : null;
      url = nextUrl ? `${origin}${nextUrl.pathname}${nextUrl.search}` : null;
    }
    return { items, more: url !== null };
  }

  /**
   * Download a file's bytes. Used with the pre-signed URL from GET /files/:id, which
   * carries its own verifier, so no Authorization header (that would force a CORS
   * preflight and is dropped on Canvas's redirect to file storage anyway).
   */
  async function getBlob(url: string): Promise<Blob> {
    const target = downloadTarget(url, baseUrl, origin);
    let res: Response;
    try {
      res = await fetch(target, { credentials: 'omit' });
    } catch {
      const err = new CanvasApiError(t('Could not download the file.'), 0, 'network', 'failed');
      throw hosted && target.startsWith(origin) ? await explained(err) : err;
    }
    if (!res.ok) throw new CanvasApiError(t('Could not download the file ({status}).', { status: res.status }), res.status, 'unknown');
    return res.blob();
  }

  /**
   * Upload a file using Canvas's three-step flow (https://canvas.instructure.com/doc/api/file.file_uploads.html):
   *   1. POST `slotPath` with the file's name/size -> Canvas returns where to upload and the form fields to send.
   *   2. POST those fields plus the file (as the LAST field) to that URL, which is often a different host
   *      (file storage), so no Authorization header is sent.
   *   3. Confirm: the storage host answers with a redirect to a Canvas URL, or Canvas's JSON directly. The
   *      browser follows redirects itself; if that final Canvas URL needs the token (401/403), or the answer
   *      only carries a Location header, we GET it with auth. The confirmed file object holds the new file id.
   */
  async function uploadFile(slotPath: string, file: File, extra: Record<string, string> = {}): Promise<UploadedFile> {
    const slot = await send<{ upload_url: string; upload_params?: Record<string, string>; file_param?: string }>('POST', slotPath, {
      name: file.name,
      size: file.size,
      content_type: file.type || undefined,
      on_duplicate: 'rename',
      ...extra,
    });

    const form = new FormData();
    for (const [key, value] of Object.entries(slot.upload_params ?? {})) form.append(key, value);
    form.append(slot.file_param ?? 'file', file); // Canvas requires the file field last

    let res: Response;
    try {
      res = await fetch(downloadTarget(slot.upload_url, baseUrl, origin), { method: 'POST', body: form, credentials: 'omit' });
    } catch {
      throw new CanvasApiError(t('The browser blocked the upload to Canvas’s file storage. Submit this file in Canvas instead.'), 0, 'network');
    }

    const asFile = async (r: Response): Promise<UploadedFile | null> => {
      const json = await r.json().catch(() => null);
      return json && typeof json.id === 'number' ? (json as UploadedFile) : null;
    };
    if (res.ok) {
      const done = await asFile(res.clone());
      if (done) return done;
    }
    const confirmUrl = res.redirected ? res.url : res.headers.get('Location');
    if (confirmUrl) {
      // The token only goes to Canvas itself. A confirm address on any other host (it comes from the storage
      // server's answer) is fetched without it.
      const target = downloadTarget(confirmUrl, baseUrl, origin);
      const answer = isCanvasOrigin(new URL(confirmUrl, canvasBase).href, baseUrl)
        ? await fetchUrl(target)
        : await fetch(target, { credentials: 'omit' }).catch(() => null);
      const confirmed = answer?.ok ? await asFile(answer) : null;
      if (confirmed) return confirmed;
    }
    throw new CanvasApiError(t('Canvas did not confirm the upload of {name} ({status}).', { name: file.name, status: res.status }), res.status, 'unknown');
  }

  return { get, getAll, getUpTo, getPage, send, graphql, getBlob, uploadFile, origin };
}

export type CanvasClient = ReturnType<typeof createClient>;
