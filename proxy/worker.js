// Courseline's Canvas proxy (Cloudflare Worker), deployed at https://api.courseline.app.
//
// Why: Canvas does not send CORS headers to courseline.app, so the browser blocks the app's API calls. The app sends them
// here instead, as https://api.courseline.app/<canvas-host>/<path>, and this Worker forwards each one to
// https://<canvas-host>/<path> and adds the CORS headers. It is the production twin of the Vite dev proxy (/canvas-proxy).
//
// What it will and won't do:
// - Only pages on ALLOWED_ORIGINS may use it (checked on the Origin header the browser sends). A script can fake that
//   header, so the checks below do not count on it.
// - Only Canvas hosted by Instructure, checked in DNS before anything is sent (isCanvasHost): a name under
//   instructure.com, or a school's own domain that is an alias (CNAME) of one. Nothing is sent anywhere else.
// - The first answer must also carry Canvas's own response headers, or the client gets a 502 and nothing else.
// - Only the paths Courseline uses: the API (/api/...) and file downloads (.../files/...).
// - The token (Authorization header) goes to the Canvas host only. A redirect to file storage is followed without it.
// - Cookies are dropped both ways. Nothing is logged or stored.

const ALLOWED_ORIGINS = new Set(['https://courseline.app', 'https://www.courseline.app']);

/** `env.DEV_ORIGIN` (e.g. http://localhost:5173) is for `npx wrangler dev --var DEV_ORIGIN:…`; never set it on the deployed Worker. */
const originAllowed = (origin, env) => ALLOWED_ORIGINS.has(origin) || (!!env?.DEV_ORIGIN && origin === env.DEV_ORIGIN);

// Which hosts are Canvas, as DNS said, kept for a few minutes so a page of requests costs one lookup.
const DNS_URL = 'https://cloudflare-dns.com/dns-query';
const HOST_TTL_MS = 5 * 60_000;
const MAX_HOSTS = 500;
const knownHosts = new Map(); // host -> { canvas, until }

// Canvas sets at least one of these on every answer, errors included.
const CANVAS_HEADERS = ['x-request-context-id', 'x-canvas-meta', 'x-canvas-user-id'];

// The browser's User-Agent too: Canvas's CDN turns away requests without one.
const PASS_REQUEST_HEADERS = ['authorization', 'accept', 'content-type', 'accept-language', 'user-agent'];
const PASS_RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'content-disposition',
  'link',
  'x-rate-limit-remaining',
  'x-request-cost',
  'cache-control',
  'etag',
  'last-modified',
];
const EXPOSE_HEADERS = 'Link, X-Rate-Limit-Remaining, X-Request-Cost, Content-Disposition, Content-Length';

const MAX_REDIRECTS = 5;

/** A public DNS name: letters, digits, hyphens and dots, with a TLD. No IPs, ports, localhost or user info. */
function validHost(host) {
  if (host.length > 253 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) return false;
  if (/(^|\.)(localhost|local|internal|courseline\.app)$/.test(host)) return false;
  return true;
}

const underInstructure = (name) => /\.instructure\.com\.?$/i.test(name);

/**
 * Whether this host is Canvas as Instructure hosts it: under instructure.com, or an alias that leads there (a school's
 * own address, e.g. canvas.school.edu -> school-vanity.instructure.com). Throws when DNS does not answer, so an
 * unchecked host is never sent anything. A Canvas a school runs on its own servers is not recognized.
 */
async function isCanvasHost(host) {
  if (underInstructure(host)) return true;
  const known = knownHosts.get(host);
  if (known && known.until > Date.now()) return known.canvas;
  const res = await fetch(`${DNS_URL}?name=${encodeURIComponent(host)}&type=A`, { headers: { accept: 'application/dns-json' } });
  if (!res.ok) throw new Error('DNS lookup failed');
  const { Status, Answer = [] } = await res.json();
  if (Status !== 0 && Status !== 3) throw new Error('DNS lookup failed'); // 3: no such name
  const canvas = Answer.some((a) => a.type === 5 && underInstructure(a.data));
  if (knownHosts.size >= MAX_HOSTS) knownHosts.clear();
  knownHosts.set(host, { canvas, until: Date.now() + HOST_TTL_MS });
  return canvas;
}

/** The API, GraphQL, and file downloads (/files/1/download, /courses/1/files/2/preview, ...). */
function allowedPath(path) {
  return path.startsWith('/api/') || /\/files\//.test(path);
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Expose-Headers': EXPOSE_HEADERS,
    Vary: 'Origin',
  };
}

function plain(status, message, origin) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...(origin ? corsHeaders(origin) : {}) } });
}

async function handle(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin || !originAllowed(origin, env)) return plain(403, 'This proxy only serves Courseline.', null);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders(origin),
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Accept, Content-Type, Accept-Language',
        'Access-Control-Max-Age': '86400',
      },
    });
  }
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) return plain(405, 'Method not allowed.', origin);

  const url = new URL(request.url);
  const match = url.pathname.match(/^\/([^/]+)(\/.*)$/);
  if (!match) return plain(404, 'Use /<canvas-host>/<path>.', origin);
  const host = match[1].toLowerCase();
  const path = match[2];
  if (!validHost(host)) return plain(400, 'Not a valid Canvas address.', origin);
  if (!allowedPath(path)) return plain(403, 'Only Canvas API and file requests go through this proxy.', origin);
  if (!(await isCanvasHost(host))) return plain(400, `${host} is not a Canvas address this proxy knows.`, origin);

  const headers = new Headers();
  for (const name of PASS_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('user-agent')) headers.set('user-agent', 'Courseline (+https://courseline.app)');
  const body = request.method === 'GET' ? undefined : await request.arrayBuffer();

  let target = new URL(`https://${host}${path}${url.search}`);
  let res = await fetch(target, { method: request.method, headers, body, redirect: 'manual' });

  // A second check that this is Canvas: anything else is refused before a byte of it reaches the browser.
  if (!CANVAS_HEADERS.some((h) => res.headers.has(h))) return plain(502, `${host} did not answer like Canvas (${res.status}).`, origin);

  // Follow redirects here, so the browser never has to (file downloads go to Canvas's storage on another host).
  // The token stays on the Canvas host; the storage address carries its own signature. The User-Agent goes along: the
  // storage answers 403 without one, and then no file opens (seen Dec 19, 2026).
  for (let hop = 0; hop < MAX_REDIRECTS && res.status >= 300 && res.status < 400 && res.headers.get('Location'); hop++) {
    target = new URL(res.headers.get('Location'), target);
    if (target.protocol !== 'https:') return plain(502, 'Canvas redirected to an insecure address.', origin);
    const sameHost = target.hostname === host;
    const nextHeaders = new Headers();
    if (sameHost) for (const [k, v] of headers) nextHeaders.set(k, v);
    else for (const name of ['accept', 'user-agent']) if (headers.get(name)) nextHeaders.set(name, headers.get(name));
    // A redirect after a write turns into a GET (what browsers do for 301/302/303).
    res = await fetch(target, { method: 'GET', headers: nextHeaders, redirect: 'manual' });
  }

  const out = new Headers(corsHeaders(origin));
  for (const name of PASS_RESPONSE_HEADERS) {
    const value = res.headers.get(name);
    if (value) out.set(name, value);
  }
  out.set('X-Content-Type-Options', 'nosniff');
  return new Response(res.body, { status: res.status, headers: out });
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch {
      const origin = request.headers.get('Origin');
      return plain(502, 'Could not reach Canvas.', origin && originAllowed(origin, env) ? origin : null);
    }
  },
};
