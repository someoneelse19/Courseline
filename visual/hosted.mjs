// The app as on courseline.app, on this computer: the real proxy/worker.js on localhost, a fake Canvas behind it, and the
// app sending everything through it (docs/cookbook.md, "Try the sign-in of courseline.app"). Nothing leaves the computer.
//
//   npm run hosted        then open the address it prints, in a browser window without other localhost sign-ins
//
// Sign in with any address under instructure.com (school.instructure.com) and the token `sam-token` or `ana-token`.
// Switches, to open in another tab or with curl (they answer with the state they leave):
//   http://localhost:8799/__test?key=on|off|other     the Worker's TOKEN_KEY: there, missing, or a new one without the old
//   http://localhost:8799/__test?worker=new|old       old: this repo's proxy/worker.js as it was before sessions
//   http://localhost:8799/__test?cookies=on|off       off: the browser never gets the cookie
//   http://localhost:8799/__test?canvas=on|off|revoked   off: Canvas answers 500; revoked: it refuses both tokens
//   http://localhost:8799/__test?worker=down|up       down: no connection to the Worker
//   http://localhost:8799/__test                      the state, and the last requests with their answers
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
process.chdir(ROOT);
const API = 'http://localhost:8799';
const PAGE = 'http://localhost:5197';
/** The last commit whose Worker knows no sessions. */
const BEFORE = 'ee36ca7';

process.env.VITE_CANVAS_PROXY_URL = API;
process.env.VITE_USE_DEV_PROXY = '';
const server = await createServer({
  configFile: join(ROOT, 'vite.config.ts'),
  root: ROOT,
  envDir: HERE, // not the .env files: no real address or token
  cacheDir: join(ROOT, 'node_modules/.vite-hosted'),
  server: { host: 'localhost', port: 5197, strictPort: true, open: false },
  logLevel: 'warn',
  clearScreen: false,
});
await server.listen();
const { fakeCanvasAnswer } = await server.ssrLoadModule('/src/test/fakeCanvas.ts');

const { default: current } = await import(pathToFileURL(join(ROOT, 'proxy/worker.js')).href);
let older = null;
const old = async () => {
  if (older) return older;
  const file = join(mkdtempSync(join(tmpdir(), 'courseline-hosted-')), 'worker.mjs');
  writeFileSync(file, execFileSync('git', ['show', `${BEFORE}:proxy/worker.js`], { cwd: ROOT }));
  return (older = (await import(pathToFileURL(file).href)).default);
};

// Keys of nothing real, made here.
const key = (fill) => Buffer.alloc(32, fill).toString('base64');
const KEYS = { on: key(5), off: undefined, other: key(6) };
const PEOPLE = { 'Bearer sam-token': { id: 42, name: 'Sam Student' }, 'Bearer ana-token': { id: 43, name: 'Ana Student' } };
const state = { key: 'on', worker: 'new', cookies: 'on', canvas: 'on' };
const seen = [];

// The Worker's own requests: the fake Canvas, and nothing else.
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (!url.hostname.endsWith('.instructure.com')) return Response.json({ Status: 0, Answer: [] }); // DNS: not a Canvas
  const headers = { 'x-request-context-id': 'fake' };
  if (state.canvas === 'off') return Response.json({}, { status: 500, headers });
  const me = state.canvas === 'revoked' ? undefined : PEOPLE[new Headers(init.headers).get('authorization')];
  if (!me) return Response.json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401, headers });
  let body = fakeCanvasAnswer(url);
  if (url.pathname === '/api/graphql') body = { data: {} };
  else if (/^\/api\/v1\/users\/self(\/profile)?$/.test(url.pathname)) body = { ...(body ?? {}), ...me };
  return Response.json(body ?? { errors: [{ message: 'Not in the fake Canvas' }] }, { status: body === undefined ? 404 : 200, headers });
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, API);
    if (url.pathname === '/__test') {
      const allowed = { key: ['on', 'off', 'other'], worker: ['new', 'old', 'down', 'up'], cookies: ['on', 'off'], canvas: ['on', 'off', 'revoked'] };
      for (const [name, value] of url.searchParams) if (allowed[name]?.includes(value)) state[name] = value === 'up' ? 'new' : value;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ state, seen: seen.slice(-40) }, null, 1));
    }
    if (state.worker === 'down') return req.destroy();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks);
    const worker = state.worker === 'old' ? await old() : current;
    const answer = await worker.fetch(new Request(API + req.url, { method: req.method, headers: req.headers, body }), { DEV_ORIGIN: PAGE, TOKEN_KEY: KEYS[state.key] });
    const headers = Object.fromEntries(answer.headers);
    if (headers['set-cookie']) headers['set-cookie'] = answer.headers.getSetCookie();
    seen.push([req.method, req.url, answer.status, req.headers.authorization ? 'token' : req.headers['x-courseline-session'] ? 'session' : '-', headers['x-courseline-session'] ?? '', (headers['set-cookie'] ?? []).map((c) => c.replace(/=[^;]*/, '=…')).join(' + ')].join(' '));
    if (state.cookies === 'off') delete headers['set-cookie'];
    res.writeHead(answer.status, headers);
    res.end(Buffer.from(await answer.arrayBuffer()));
  })
  .listen(8799, 'localhost', () => console.log(`App: ${PAGE}\nWorker: ${API} (switches: ${API}/__test)\nAddress: school.instructure.com   Token: sam-token or ana-token\nStop with Ctrl+C.`));
