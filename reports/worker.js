// Receives Courseline's crash reports (Cloudflare Worker), deployed at https://reports.courseline.app.
//
// The app never sends one by itself: the student presses "Send report" on the crash screen, where the report is shown
// (src/lib/crashReport.ts). This keeps only the fields it knows, for 90 days, and not who sent them: no address, no
// cookie, nothing else of the request. The same crash on the same day is counted, not kept again.
//
// To read them: Cloudflare dashboard → Storage & databases → Workers KV → courseline-reports. Keys are <day>:<hash>.

const ALLOWED_ORIGINS = new Set(['https://courseline.app', 'https://www.courseline.app']);

// What a report holds, and the most characters of each (keep in step with CrashReport in src/lib/crashReport.ts).
const FIELDS = { version: 40, screen: 200, message: 500, stack: 4000, browser: 300, language: 10 };
const MAX_BYTES = 20_000; // the longest report, in accented letters
const KEEP_SECONDS = 90 * 24 * 3600;
const MAX_A_DAY = 200; // different crashes kept in a day, so nobody can fill the storage

const cors = (origin) => ({ 'Access-Control-Allow-Origin': origin, Vary: 'Origin' });
const answer = (status, origin, headers = {}) => new Response(null, { status, headers: { ...(origin ? cors(origin) : {}), ...headers } });

/** The known fields, cut to length, or null when this is not a report. */
function clean(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const report = {};
  for (const [name, max] of Object.entries(FIELDS)) {
    if (typeof body[name] !== 'string') return null;
    report[name] = body[name].slice(0, max);
  }
  return report.message ? report : null;
}

/** The same crash: what broke and where in the code, whatever the browser or the screen. */
async function idOf(report) {
  const text = [report.version, report.message, report.stack].join('\n');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...hash.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!origin || !ALLOWED_ORIGINS.has(origin)) return answer(403, null);
    if (request.method === 'OPTIONS') {
      return answer(204, origin, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
    }
    if (request.method !== 'POST') return answer(405, origin);
    // The length is checked before reading where it is given, and always after.
    if (Number(request.headers.get('Content-Length')) > MAX_BYTES) return answer(413, origin);
    const raw = await request.arrayBuffer();
    if (raw.byteLength > MAX_BYTES) return answer(413, origin);

    let report;
    try {
      report = clean(JSON.parse(new TextDecoder().decode(raw)));
    } catch {
      report = null;
    }
    if (!report) return answer(400, origin);

    const day = new Date().toISOString().slice(0, 10);
    const key = `${day}:${await idOf(report)}`;
    const saved = await env.REPORTS.get(key, 'json');
    if (!saved && (await env.REPORTS.list({ prefix: `${day}:`, limit: MAX_A_DAY })).keys.length >= MAX_A_DAY) return answer(429, origin);
    await env.REPORTS.put(key, JSON.stringify({ ...report, times: (saved?.times ?? 0) + 1 }), { expirationTtl: KEEP_SECONDS });
    return answer(204, origin);
  },
};
