// Courseline's Canvas proxy (Cloudflare Worker), deployed at https://api.courseline.app.
//
// Why: Canvas does not send CORS headers to courseline.app, so the browser blocks the app's API calls. The app sends them
// here instead, as https://api.courseline.app/<canvas-host>/<path>, and this Worker forwards each one to
// https://<canvas-host>/<path> and adds the CORS headers. It is the production twin of the Vite dev proxy (/canvas-proxy).
//
// What it will and won't do:
// - Only pages on ALLOWED_ORIGINS may use it (checked on the Origin header the browser sends).
// - Only Canvas: the first answer must carry Canvas's own response headers, or the client gets a 502 and nothing else.
//   So it is not an open proxy to the rest of the web.
// - Only the paths Courseline uses: the API (/api/...) and file downloads (.../files/...).
// - The token (Authorization header) goes to the Canvas host only. A redirect to file storage is followed without it.
// - Cookies are dropped both ways. Nothing is logged or stored.

const ALLOWED_ORIGINS = new Set(['https://courseline.app', 'https://www.courseline.app', 'http://localhost:5173']);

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

async function handle(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return plain(403, 'This proxy only serves Courseline.', null);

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

  const headers = new Headers();
  for (const name of PASS_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('user-agent')) headers.set('user-agent', 'Courseline (+https://courseline.app)');
  const body = request.method === 'GET' ? undefined : await request.arrayBuffer();

  let target = new URL(`https://${host}${path}${url.search}`);
  let res = await fetch(target, { method: request.method, headers, body, redirect: 'manual' });

  // Only Canvas: anything else is refused before a byte of it reaches the browser.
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
  async fetch(request) {
    try {
      return await handle(request);
    } catch {
      const origin = request.headers.get('Origin');
      return plain(502, 'Could not reach Canvas.', origin && ALLOWED_ORIGINS.has(origin) ? origin : null);
    }
  },
};
