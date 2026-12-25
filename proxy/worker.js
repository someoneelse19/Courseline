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
// - The token goes to the Canvas host only. A redirect to file storage is followed without it.
// - Canvas's cookies are dropped both ways. Nothing is logged or stored.
//
// The token comes in one of two ways (docs/subsystems/auth.md):
// - In the Authorization header, as the app has it (a local build, an older app, a browser that refuses the cookie).
// - In this Worker's own cookie, which no script can read. POST /session seals the token into it under the secret
//   TOKEN_KEY; the app then only names its session (X-Courseline-Session). What such a request may ask for is listed in
//   ROUTES, because a script on the page could send one too: nothing on the list hands out a token or a login.
//
// Secrets: TOKEN_KEY (32 bytes in base64, `openssl rand -base64 32`); without it /session answers 501 and the app keeps
// to the first way. To change the key, move the old one to TOKEN_KEY_OLD: each cookie moves to the new one
// when the app has it set anew, at the student's first visit a day or more after the last time.
//
// One file without imports, so that it can also be pasted into Cloudflare's editor. A new Canvas call in the app needs
// its line in ROUTES, deployed before the app (src/api/canvas/workerRoutes.test.ts fails without it).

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
const EXPOSE_HEADERS = 'Link, X-Rate-Limit-Remaining, X-Request-Cost, Content-Disposition, Content-Length, X-Courseline-Session, X-Courseline-Problem';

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
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Expose-Headers': EXPOSE_HEADERS,
    Vary: 'Origin',
  };
}

/**
 * An answer of this Worker's own that a student may get to see. The app says it in their language, by `problem` (the
 * header; src/api/session.ts, serverProblem); the sentence is for whoever reads it here.
 */
const problemAnswer = (status, problem, message, origin) => plain(status, message, origin, { 'X-Courseline-Problem': problem });

function plain(status, message, origin, extra = {}) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...(origin ? corsHeaders(origin) : {}), ...extra } });
}

// --- The session cookie -------------------------------------------------------------------------------------------
//
// `__Host-courseline-<session>=1.<key id>.<host>.<iv>.<sealed>`: the token and the time, AES-GCM under TOKEN_KEY. The name
// and the parts before it are authenticated too, so the token goes nowhere but where it was made for. One for each
// session: a sign-in that fails, wherever it stops, leaves the one before it as it was.
//
// The session's number is made by the app and is no secret. It has to come with each request (X-Courseline-Session):
// a request from elsewhere cannot carry it without a preflight, and a tab that is still signed in as another student
// hears so instead of reading this one's Canvas.

// __Host-: this host only, https only. The prefix also keeps other subdomains from setting it.
const COOKIE = '__Host-courseline';
const COOKIE_FLAGS = 'Path=/; HttpOnly; Secure; SameSite=Strict';
const COOKIE_MAX_AGE = 400 * 24 * 3600; // Chrome's limit
const SESSION_ID = /^[A-Za-z0-9_-]{16,64}$/;

const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64 = (text) => Uint8Array.from(atob(text.trim().replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const importedKeys = new Map(); // secret -> { id, key }, or null for one that is no key
async function importKey(secret) {
  if (!secret) return null;
  if (importedKeys.has(secret)) return importedKeys.get(secret);
  let made = null;
  try {
    const bytes = fromBase64(secret);
    if (bytes.length === 32) {
      const id = toBase64Url(await crypto.subtle.digest('SHA-256', bytes)).slice(0, 8);
      made = { id, key: await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']) };
    }
  } catch {
    /* not base64 */
  }
  importedKeys.set(secret, made);
  return made;
}

const boundTo = (keyId, host, session) => new TextEncoder().encode(`courseline-session|1|${keyId}|${host}|${session}`);

async function sealCookie({ id, key }, host, token, session) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = new TextEncoder().encode(JSON.stringify({ token, at: Date.now() }));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: boundTo(id, host, session) }, key, text);
  return `${COOKIE}-${session}=1.${id}.${host}.${toBase64Url(iv)}.${toBase64Url(sealed)}; Max-Age=${COOKIE_MAX_AGE}; ${COOKIE_FLAGS}`;
}

const cookiesOf = (request) => (request.headers.get('Cookie') ?? '').split(/;\s*/).filter((part) => part.startsWith(COOKIE));
const gone = (name) => `${name}=; Max-Age=0; ${COOKIE_FLAGS}`;

/** This session's cookie as sent: null when there is none, undefined when it is not one of ours. */
function readCookie(request, session) {
  const name = `${COOKIE}-${session}=`;
  const pair = cookiesOf(request).find((part) => part.startsWith(name));
  if (!pair) return null;
  // The host has dots of its own, so it is what lies between the first two parts and the last two.
  const m = pair.slice(name.length).match(/^1\.([\w-]+)\.([a-z0-9.-]+)\.([\w-]+)\.([\w-]+)$/);
  return m ? { session, keyId: m[1], host: m[2], iv: m[3], sealed: m[4] } : undefined;
}

/** What is in the cookie; null when neither key opens it. */
async function openCookie(cookie, env) {
  for (const secret of [env?.TOKEN_KEY, env?.TOKEN_KEY_OLD]) {
    const k = await importKey(secret);
    if (k?.id !== cookie.keyId) continue;
    try {
      const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(cookie.iv), additionalData: boundTo(k.id, cookie.host, cookie.session) }, k.key, fromBase64(cookie.sealed));
      return JSON.parse(new TextDecoder().decode(text));
    } catch {
      return null;
    }
  }
  return null;
}

/** The token of this session (for `host`, when given), or why there is none (see sessionProblem). */
async function tokenOf(request, env, session, host) {
  if (!(await importKey(env?.TOKEN_KEY))) return { problem: 'off' };
  const cookie = readCookie(request, session);
  if (cookie === null) return { problem: 'missing' };
  if (cookie && host && cookie.host !== host) return { problem: 'changed' };
  const open = cookie && (await openCookie(cookie, env));
  return open ? { cookie, token: open.token } : { problem: 'unreadable' };
}

/** The Worker's own "no": the header tells the app it is not Canvas speaking. 'off' is ours to mend, the rest means "sign in again". */
const sessionProblem = (reason, origin) =>
  plain(reason === 'off' ? 503 : 401, reason === 'off' ? 'Sessions are off.' : 'Sign in again.', origin, { 'X-Courseline-Session': reason, 'Cache-Control': 'no-store' });

/**
 * GET: can this Worker keep tokens? With a session named: sets its cookie anew, for longer and under the current key.
 * Only this does, never an answer from Canvas: one that arrives after signing out would bring the cookie back. Cookies
 * of other sessions go: the app has one, and what else is there was left by a browser whose storage was cleared.
 * POST: sign in. DELETE: sign out.
 */
async function handleSession(request, env, origin) {
  const answer = (status, extra = {}, body = null) => new Response(body, { status, headers: { ...corsHeaders(origin), 'Cache-Control': 'no-store', ...extra } });

  if (request.method === 'DELETE') {
    const session = request.headers.get('X-Courseline-Session') ?? '';
    return SESSION_ID.test(session) ? answer(204, { 'Set-Cookie': gone(`${COOKIE}-${session}`) }) : plain(400, 'Which session?', origin);
  }

  const key = await importKey(env?.TOKEN_KEY);
  if (!key) return plain(501, 'This server keeps no tokens.', origin);
  if (request.method === 'GET') {
    const session = request.headers.get('X-Courseline-Session');
    if (session === null) return answer(204);
    const { problem, cookie, token } = await tokenOf(request, env, session);
    if (problem) return sessionProblem(problem, origin);
    const res = answer(204, { 'Set-Cookie': await sealCookie(key, cookie.host, token, session) });
    for (const name of cookiesOf(request).map((part) => part.split('=')[0])) if (name !== `${COOKIE}-${session}`) res.headers.append('Set-Cookie', gone(name));
    return res;
  }
  if (request.method !== 'POST') return plain(405, 'Method not allowed.', origin);

  const { host: typed, token, session } = (await request.json().catch(() => null)) ?? {};
  const host = String(typed).toLowerCase();
  if (typeof token !== 'string' || !/^[\x21-\x7e]{1,1000}$/.test(token) || !SESSION_ID.test(String(session))) return problemAnswer(400, 'token', 'Not a valid sign-in.', origin);
  if (!validHost(host)) return problemAnswer(400, 'address', 'Not a valid Canvas address.', origin);
  if (!(await isCanvasHost(host))) return problemAnswer(400, 'address', `${host} is not a Canvas address this proxy knows.`, origin);

  const headers = { authorization: `Bearer ${token}`, accept: 'application/json', 'user-agent': request.headers.get('User-Agent') || OWN_AGENT };
  const res = await fetch(`https://${host}/api/v1/users/self`, { headers, redirect: 'manual' });
  if (!CANVAS_HEADERS.some((h) => res.headers.has(h))) return problemAnswer(502, 'no-canvas', `${host} did not answer like Canvas (${res.status}).`, origin);
  // Canvas's own words, for the app to read as it reads any other answer.
  if (res.status !== 200) return answer(res.status < 400 ? 502 : res.status, { 'Content-Type': res.headers.get('Content-Type') ?? 'text/plain' }, res.status < 400 ? null : res.body);
  return answer(204, { 'Set-Cookie': await sealCookie(key, host, token, session) });
}

// --- What the cookie may be used for ------------------------------------------------------------------------------

// Every call the app makes, under /api/v1. Left out on purpose, since each hands out a token or a login: users/:id/tokens
// (making or renewing one), login/session_token, jwts, inst_access_tokens, external_tools/sessionless_launch,
// observer_pairing_codes, and the rest of what Canvas can do.
//   :id a number (Canvas puts "~" in some)   :me the student (Canvas's "next" links may have the number for "self")
//   :in courses/:id or groups/:id            :slug a page's address, or a word
// After the path: `form` a file may come in the request itself; `?x` a query a write may have; `body:x` see BODIES.
const ROUTES = `
GET /users/:me/profile
GET /users/:me
PUT /users/self body:user
GET /users/:me/avatars
POST /users/self/files
GET /users/:me/files/quota
GET /users/:me/folders
GET /users/self/folders/root
GET /users/:me/communication_channels
POST /users/self/communication_channels body:contact
DELETE /users/self/communication_channels/:id
GET /users/:me/communication_channels/:id/notification_preferences
PUT /users/self/communication_channels/:id/notification_preference_categories/:slug
GET /users/:me/user_generated_tokens
DELETE /users/self/tokens/:id
GET /users/:me/course_nicknames
PUT,DELETE /users/self/course_nicknames/:id
GET /users/:me/colors
PUT /users/self/colors/:slug
GET,PUT /users/self/dashboard_positions
POST,DELETE /users/self/favorites/courses/:id
GET /users/:me/history
GET /users/:me/eportfolios
GET /users/:me/groups
GET /users/:me/enrollments
GET /users/:me/missing_submissions
GET /users/:me/graded_submissions
GET /users/:me/upcoming_events
GET /users/:me/activity_stream
GET /users/:me/activity_stream/summary
GET /accounts/self/help_links
GET /accounts/:me/account_notifications
DELETE /accounts/self/account_notifications/:id
GET /search/all_courses
GET /epub_exports
GET /courses
GET /courses/:id
GET /courses/:id/tabs
GET /courses/:id/outcome_rollups
GET /courses/:id/outcome_results
GET /courses/:id/conferences
GET /courses/:id/collaborations
GET /courses/:id/groups
GET /courses/:id/enrollments
POST /courses/:id/enrollments/:id/accept
POST /courses/:id/enrollments/:id/reject
GET /courses/:id/smartsearch
POST /courses/:id/epub_exports
GET /courses/:id/epub_exports/:id
GET /courses/:id/grading_periods
GET /courses/:id/grading_standards
GET /courses/:id/grading_standards/:id
GET /courses/:id/students/submissions
GET /courses/:id/assignment_groups
GET /courses/:id/assignments
GET /courses/:id/assignments/:id
GET /courses/:id/assignments/:id/users/:id/group_members
POST /courses/:id/assignments/:id/submissions
GET /courses/:id/assignments/:id/submissions/:me
PUT /courses/:id/assignments/:id/submissions/:id
POST /courses/:id/assignments/:id/submissions/self/files
POST /courses/:id/assignments/:id/submissions/:id/comments/files
PUT /courses/:id/assignments/:id/submissions/:id/read
PUT /courses/:id/assignments/:id/submissions/:id/read/comment
GET,PUT /courses/:id/assignments/:id/anonymous_submissions/:slug
POST /courses/:id/rubric_associations/:id/rubric_assessments
PUT /courses/:id/rubric_associations/:id/rubric_assessments/:id
GET /courses/:id/quizzes
GET /courses/:id/quizzes/:id
GET /courses/:id/quizzes/:id/questions
GET,POST /courses/:id/quizzes/:id/submissions
POST /courses/:id/quizzes/:id/submissions/self/files
POST /courses/:id/quizzes/:id/submissions/:id/complete
GET /courses/:id/quizzes/:id/submissions/:id/time
GET,POST /quiz_submissions/:id/questions
PUT /quiz_submissions/:id/questions/:id/flag
PUT /quiz_submissions/:id/questions/:id/unflag
GET /courses/:id/modules
GET /courses/:id/modules/:id/items
POST /courses/:id/modules/:id/items/:id/mark_read
POST /courses/:id/modules/:id/items/:id/select_mastery_path
PUT,DELETE /courses/:id/modules/:id/items/:id/done
GET /courses/:id/module_item_sequence
GET /courses/:id/front_page
GET,POST /:in/pages
GET,PUT,DELETE /:in/pages/:slug
GET /:in/pages/:slug/revisions
GET,POST /:in/pages/:slug/revisions/:id
GET /:in/users
GET /:in/folders/root
GET /:in/files
GET /:in/discussion_topics
POST /:in/discussion_topics form
GET,PUT,DELETE /:in/discussion_topics/:id
GET /:in/discussion_topics/:id/view
PUT /:in/discussion_topics/:id/read
PUT /:in/discussion_topics/:id/read_all
PUT,DELETE /:in/discussion_topics/:id/subscribed
POST /:in/discussion_topics/:id/entries form
PUT,DELETE /:in/discussion_topics/:id/entries/:id
POST /:in/discussion_topics/:id/entries/:id/replies form
POST /:in/discussion_topics/:id/entries/:id/rating
DELETE /:in/discussion_topics/:id/entries/:id/read
POST /groups
GET /groups/:id
POST /groups/:id/memberships
DELETE /groups/:id/users/self
POST /groups/:id/invite
POST /groups/:id/files
GET,PUT /folders/:id
DELETE /folders/:id ?force
GET,POST /folders/:id/folders
GET,POST /folders/:id/files
GET,PUT,DELETE /files/:id
GET /files/:id/create_success
GET,POST /conversations
GET /conversations/unread_count
GET,PUT,DELETE /conversations/:id
POST /conversations/:id/add_message
POST /conversations/:id/add_recipients
GET,POST /calendar_events
PUT /calendar_events/:id
DELETE /calendar_events/:id ?which
POST /calendar_events/:id/reservations
POST /calendar_events/:id/reservations/:id
GET /appointment_groups
GET /planner/items
GET,POST /planner_notes
PUT,DELETE /planner_notes/:id
POST /planner/overrides
PUT /planner/overrides/:id
`;

const ID = '\\d+(?:~\\d+)?';
const PLACES = { id: ID, me: `(?:self|${ID})`, in: `(?:courses|groups)/${ID}`, slug: '[^/]+' };
const routes = ROUTES.trim()
  .split('\n')
  .map((line) => {
    const [methods, path, ...notes] = line.split(' ');
    return {
      methods: methods.split(','),
      path: new RegExp(`^/api/v1${path.replace(/:(\w+)/g, (_, name) => PLACES[name])}$`),
      form: notes.includes('form'),
      query: notes.filter((n) => n.startsWith('?')).map((n) => n.slice(1)),
      body: notes.find((n) => n.startsWith('body:'))?.slice(5),
    };
  });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const only = (v, names) => isObject(v) && Object.keys(v).every((k) => names.includes(k));

/** Writes to the student's account, down to the fields Courseline has forms for (no email address, no password). */
const BODIES = {
  user: (b) =>
    only(b, ['user']) &&
    only(b.user, ['name', 'short_name', 'bio', 'pronouns', 'time_zone', 'locale', 'avatar']) &&
    (b.user.avatar === undefined || only(b.user.avatar, ['token'])),
  contact: (b) =>
    only(b, ['communication_channel']) && only(b.communication_channel, ['type', 'address']) && ['email', 'sms'].includes(b.communication_channel.type),
};

// Rails takes a parameter from the address or the body alike: these would change the method, or whose request it is.
// Brackets in front too: some versions of Rack skip them.
const NEVER = /^[\s[\]]*(_method|access_token|as_user_id|become_\w+|me)\s*([[\]]|$)/;

function queryNames(search) {
  return search
    .replace(/^\?/, '')
    .split(/[&;]/) // older versions of Rack split on both
    .filter(Boolean)
    .map((pair) => decodeURIComponent(pair.split('=')[0].replace(/\+/g, ' ')));
}

/** Whether a decoded piece of a path could mean something else to Canvas than it does here. */
const odd = (part) => /[/\\;%?#\u0000-\u001f\u007f]/.test(part) || /^\.*$/.test(part);

/** The line in ROUTES for this request, or null: not a call the app makes, or written in a way it never writes one. */
function routeFor(method, path, search) {
  try {
    const parts = path.slice(1).split('/');
    if (parts.some((p) => p.includes(';') || odd(decodeURIComponent(p)))) return null;
    const names = queryNames(search);
    if (names.some((n) => NEVER.test(n))) return null;
    const route = routes.find((r) => r.methods.includes(method) && r.path.test(path));
    return route && (method === 'GET' || names.every((n) => route.query.includes(n))) ? route : null;
  } catch {
    return null; // a "%" that is no code
  }
}

const MUTATIONS = ['updateMyInboxSettings', 'updateNotificationPreferences'];

/**
 * Whether a GraphQL document only reads, or makes one of MUTATIONS. Read as GraphQL reads it: exactly one operation, any
 * number of fragments. What the app never writes (comments, block strings, backslashes, anything but plain ASCII) is refused, so
 * nothing in it can be read in two ways.
 */
function graphqlAllowed(text) {
  if (typeof text !== 'string' || text.length > 40_000 || /[^\n\x20-\x7e]|[#\\]|"{3}/.test(text)) return false;
  const tokens = text.match(/"[^"\n]*"|[A-Za-z_]\w*|-?\d[\w.+-]*|\.\.\.|[!$&()=:@[\]{|}]|[^\s,]/g) ?? [];
  if (tokens.some((k) => k.length === 1 && !/[\w!$&()=:@[\]{|}]/.test(k))) return false;
  const isName = (k) => /^[A-Za-z_]\w*$/.test(k ?? '');
  let i = 0;
  let operations = 0;
  /** Past what lies between the bracket at `i` and its partner. */
  const skip = () => {
    const open = [];
    do {
      const k = tokens[i++];
      if (k === undefined) return false;
      if ('([{'.includes(k)) open.push({ '(': ')', '[': ']', '{': '}' }[k]);
      else if (')]}'.includes(k) && open.pop() !== k) return false;
    } while (open.length);
    return true;
  };
  while (i < tokens.length) {
    const kind = tokens[i] === '{' ? 'query' : tokens[i++];
    if (!['query', 'mutation', 'fragment'].includes(kind)) return false;
    if (kind !== 'fragment' && ++operations > 1) return false;
    // What may stand before the "{": a name (a fragment's also says of what), the variables, directives.
    if (kind === 'fragment') {
      if (!isName(tokens[i]) || tokens[i + 1] !== 'on' || !isName(tokens[i + 2])) return false;
      i += 3;
    } else {
      if (isName(tokens[i])) i++;
      if (tokens[i] === '(' && !skip()) return false;
    }
    while (tokens[i] === '@') {
      if (!isName(tokens[i + 1])) return false;
      i += 2;
      if (tokens[i] === '(' && !skip()) return false;
    }
    if (tokens[i] !== '{') return false;
    if (kind !== 'mutation') {
      if (!skip()) return false;
      continue;
    }
    // What a mutation does is its outermost fields. A fragment there could hold another, so none may be.
    i++;
    while (tokens[i] !== '}') {
      let name = tokens[i++];
      if (tokens[i] === ':') {
        name = tokens[i + 1];
        i += 2;
      }
      if (!MUTATIONS.includes(name)) return false;
      if (tokens[i] === '(' && !skip()) return false;
      if (tokens[i] === '{' && !skip()) return false;
    }
    i++;
  }
  return operations === 1;
}

/**
 * The body to send for a request made with the cookie, or null when it may not be sent. Where what is in the JSON was
 * checked, it is written out again, so that Canvas reads the same (a name given twice, say); any other goes on as it came,
 * which for a long text is half the work (the free plan allows 10 ms of it a request).
 */
async function checkedBody(request, path, search) {
  if (request.headers.has('X-HTTP-Method-Override')) return null;
  const graphql = path === '/api/graphql' && request.method === 'POST' && !search;
  const route = graphql ? {} : routeFor(request.method, path, search);
  if (!route) return null;
  if (request.method === 'GET') return {};
  const buffer = await request.arrayBuffer();
  if (!buffer.byteLength) return graphql || route.body ? null : {};
  const type = (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  if (type === 'multipart/form-data' && route.form) {
    // A look only, which a field written oddly gets past. What this rests on: Canvas has no other write at the paths
    // marked `form` (routes.rb), so a changed method finds nothing there. Keep to that when marking another.
    const start = new TextDecoder('latin1').decode(buffer.slice(0, 65_536));
    return /name="?(_method|access_token|as_user_id)/i.test(start) ? null : { body: buffer };
  }
  if (type !== 'application/json') return null;
  let json;
  try {
    json = JSON.parse(new TextDecoder().decode(buffer));
  } catch {
    return null;
  }
  if (!isObject(json) || Object.keys(json).some((k) => NEVER.test(k))) return null;
  if (graphql && !(only(json, ['query', 'variables']) && graphqlAllowed(json.query))) return null;
  if (route.body && !BODIES[route.body](json)) return null;
  return { body: graphql || route.body ? JSON.stringify(json) : buffer };
}

// --- Passing requests on ------------------------------------------------------------------------------------------

const OWN_AGENT = 'Courseline (+https://courseline.app)';

async function handle(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin || !originAllowed(origin, env)) return plain(403, 'This proxy only serves Courseline.', null);

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders(origin),
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Accept, Content-Type, Accept-Language, X-Courseline-Session',
        'Access-Control-Max-Age': '86400',
      },
    });
  }
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(request.method)) return plain(405, 'Method not allowed.', origin);

  const url = new URL(request.url);
  if (url.pathname === '/session') return handleSession(request, env, origin);
  const match = url.pathname.match(/^\/([^/]+)(\/.*)$/);
  if (!match) return plain(404, 'Use /<canvas-host>/<path>.', origin);
  const host = match[1].toLowerCase();
  const path = match[2];
  if (!validHost(host)) return problemAnswer(400, 'address', 'Not a valid Canvas address.', origin);
  if (!allowedPath(path)) return problemAnswer(403, 'not-passed-on', 'Only Canvas API and file requests go through this proxy.', origin);
  if (!(await isCanvasHost(host))) return problemAnswer(400, 'address', `${host} is not a Canvas address this proxy knows.`, origin);

  const headers = new Headers();
  for (const name of PASS_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('user-agent')) headers.set('user-agent', OWN_AGENT);

  // With the cookie: the token comes out of it here, and only for a call on the list.
  const session = headers.has('authorization') ? null : request.headers.get('X-Courseline-Session');
  let body;
  if (session === null) body = request.method === 'GET' ? undefined : await request.arrayBuffer();
  else {
    const { problem, token } = await tokenOf(request, env, session, host);
    if (problem) return sessionProblem(problem, origin);
    const checked = await checkedBody(request, path, url.search);
    if (!checked) return problemAnswer(403, 'not-passed-on', 'Courseline’s server does not pass this request on.', origin);
    body = checked.body;
    headers.set('authorization', `Bearer ${token}`);
  }

  let target = new URL(`https://${host}${path}${url.search}`);
  let res = await fetch(target, { method: request.method, headers, body, redirect: 'manual' });

  // A second check that this is Canvas: anything else is refused before a byte of it reaches the browser.
  if (!CANVAS_HEADERS.some((h) => res.headers.has(h))) return problemAnswer(502, 'no-canvas', `${host} did not answer like Canvas (${res.status}).`, origin);

  // Follow redirects here, so the browser never has to (file downloads go to Canvas's storage on another host).
  // The token stays on the Canvas host; the storage address carries its own signature. The User-Agent goes along: the
  // storage answers 403 without one, and then no file opens (seen Dec 19, 2026).
  for (let hop = 0; hop < MAX_REDIRECTS && res.status >= 300 && res.status < 400 && res.headers.get('Location'); hop++) {
    target = new URL(res.headers.get('Location'), target);
    if (target.protocol !== 'https:') return problemAnswer(502, 'no-canvas', 'Canvas redirected to an insecure address.', origin);
    const sameHost = target.host === host;
    const nextHeaders = new Headers();
    if (sameHost) for (const [k, v] of headers) nextHeaders.set(k, v);
    else for (const name of ['accept', 'user-agent']) if (headers.get(name)) nextHeaders.set(name, headers.get(name));
    if (sameHost && session !== null && !routeFor('GET', target.pathname, target.search)) nextHeaders.delete('authorization');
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
      return problemAnswer(502, 'no-canvas', 'Could not reach Canvas.', origin && originAllowed(origin, env) ? origin : null);
    }
  },
};
