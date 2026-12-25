// @vitest-environment node
// The session cookie: how the token gets into it, when it is used, and what it may be used for. That every call of the
// app does get through is in src/api/canvas/workerRoutes.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './worker.js';

const CANVAS = { 'x-request-context-id': 'r1' };
const HOST = 'school.instructure.com';
const SESSION = 'a'.repeat(32);
/** Keys made here, of nothing real. */
const key = (fill) => btoa(String.fromCharCode(...new Uint8Array(32).fill(fill)));
const ENV = { TOKEN_KEY: key(1) };

let sent;
let answers;
beforeEach(() => {
  sent = [];
  answers = [];
  vi.stubGlobal('fetch', async (url, init) => {
    sent.push({ url: String(url), method: init.method ?? 'GET', headers: new Headers(init.headers), body: init.body && (typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body)) });
    return answers.shift() ?? Response.json({ id: 42 }, { headers: CANVAS });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ask = (path, { origin = 'https://courseline.app', env = ENV, ...init } = {}) =>
  worker.fetch(new Request(`https://api.courseline.app${path}`, { ...init, headers: { Origin: origin, 'User-Agent': 'Browser/1', ...init.headers } }), env);
const post = (body, options) => ask('/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...options });
const signIn = async (options, session = SESSION) => {
  const res = await post({ host: HOST, token: 'SECRET-TOKEN', session }, options);
  sent = [];
  return res.headers.get('set-cookie').split(';')[0];
};
/** A request as the signed-in app makes it. */
const use = (cookie, path, { session = SESSION, headers, host = HOST, ...init } = {}) =>
  ask(`/${host}${path}`, { ...init, headers: { 'X-Courseline-Session': session, ...(cookie ? { Cookie: `other=1; ${cookie}` } : {}), ...headers } });
const write = (cookie, method, path, body, headers) => use(cookie, path, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });

describe('signing in', () => {
  it('checks the token with Canvas and answers with a cookie that no script can read, and no token', async () => {
    const res = await post({ host: 'School.Instructure.com', token: 'SECRET-TOKEN', session: SESSION });
    expect(res.status).toBe(204);
    expect(sent.map((s) => [s.url, s.headers.get('authorization')])).toEqual([[`https://${HOST}/api/v1/users/self`, 'Bearer SECRET-TOKEN']]);
    const set = res.headers.get('set-cookie');
    expect(set).toMatch(new RegExp(`^__Host-courseline-${SESSION}=`));
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=34560000']) expect(set).toContain(flag);
    expect(set).not.toMatch(/Domain/i);
    expect(set + atob(set.split('.').at(-1).split(';')[0].replace(/-/g, '+').replace(/_/g, '/'))).not.toContain('SECRET');
    expect(res.headers.get('access-control-allow-origin')).toBe('https://courseline.app');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('gives no cookie for a token Canvas refuses, and passes on why', async () => {
    answers = [Response.json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401, headers: CANVAS })];
    const res = await post({ host: HOST, token: 'BAD', session: SESSION });
    expect([res.status, res.headers.get('set-cookie'), res.headers.get('x-courseline-session')]).toEqual([401, null, null]);
    expect(await res.text()).toContain('Invalid access token.');
  });

  it('sends the token nowhere but to a Canvas, and takes nothing half-made', async () => {
    for (const host of ['evil.test', '127.0.0.1', 'localhost', `${HOST}/x`, `${HOST}:1`, `user@${HOST}`, undefined]) {
      answers = [Response.json({ Status: 0, Answer: [] })]; // what DNS says of evil.test
      expect((await post({ host, token: 'SECRET-TOKEN', session: SESSION })).status).toBe(400);
    }
    for (const body of [{}, null, { host: HOST, token: 'a b', session: SESSION }, { host: HOST, token: 'a\nb', session: SESSION }, { host: HOST, token: 'T', session: 'x.y' }, { host: HOST, token: 'T' }]) expect((await post(body)).status).toBe(400);
    expect(sent.every((s) => !s.headers.get('authorization'))).toBe(true);
  });

  it('gives no cookie when the site does not answer like Canvas, or sends the question elsewhere', async () => {
    answers = [Response.json({ id: 42 }), new Response(null, { status: 302, headers: { ...CANVAS, Location: 'https://evil.test/' } })];
    for (let i = 0; i < 2; i++) {
      const res = await post({ host: HOST, token: 'T', session: SESSION });
      expect([res.status, res.headers.get('set-cookie')]).toEqual([502, null]);
    }
    expect(sent).toHaveLength(2);
  });

  it('is for Courseline’s own pages only: no other subdomain, no other site', async () => {
    const cookie = await signIn();
    for (const origin of ['https://evil.test', 'https://other.courseline.app', 'http://courseline.app', 'null']) {
      expect((await post({ host: HOST, token: 'T', session: SESSION }, { origin })).status).toBe(403);
      const res = await ask(`/${HOST}/api/v1/courses`, { origin, headers: { Cookie: cookie, 'X-Courseline-Session': SESSION } });
      expect([res.status, res.headers.get('access-control-allow-origin')]).toEqual([403, null]);
    }
    expect((await post({ host: HOST, token: 'T', session: SESSION }, { origin: 'https://www.courseline.app' })).headers.get('access-control-allow-origin')).toBe('https://www.courseline.app');
  });

  it('does not mind space around the key', async () => {
    const cookie = await signIn({ env: { TOKEN_KEY: `  ${key(1)}\n` } });
    expect((await use(cookie, '/api/v1/courses')).status).toBe(200);
  });

  it('says that it cannot, without a key or with one that is none', async () => {
    for (const TOKEN_KEY of [undefined, '', 'not base64!', btoa('short')]) {
      expect((await ask('/session', { env: { TOKEN_KEY } })).status).toBe(501);
      expect((await post({ host: HOST, token: 'T', session: SESSION }, { env: { TOKEN_KEY } })).status).toBe(501);
    }
    expect((await ask('/session', { env: null })).status).toBe(501);
    expect((await ask('/session')).status).toBe(204);
    expect(sent).toHaveLength(0);
  });
});

describe('using the cookie', () => {
  it('asks Canvas with the token, and shows it to no one', async () => {
    const cookie = await signIn();
    const res = await use(cookie, '/api/v1/courses?per_page=100');
    expect(res.status).toBe(200);
    expect(sent[0].headers.get('authorization')).toBe('Bearer SECRET-TOKEN');
    expect(sent[0].headers.get('cookie')).toBeNull();
    expect(sent[0].headers.get('x-courseline-session')).toBeNull();
    expect(JSON.stringify([...res.headers]) + (await res.text())).not.toContain('SECRET');
  });

  it('is not used without the session’s number, and the Authorization header goes first', async () => {
    const cookie = await signIn();
    await ask(`/${HOST}/api/v1/courses`, { headers: { Cookie: cookie } });
    expect(sent[0].headers.get('authorization')).toBeNull();
    await use(cookie, '/api/v1/anything/at/all', { headers: { Authorization: 'Bearer OWN' } });
    expect(sent[1].headers.get('authorization')).toBe('Bearer OWN');
  });

  const problem = async (res) => [res.status, res.headers.get('x-courseline-session'), res.headers.get('access-control-expose-headers').includes('X-Courseline-Session')];
  it('says in its own words that the sign-in is gone', async () => {
    const cookie = await signIn();
    expect(await problem(await use(null, '/api/v1/courses'))).toEqual([401, 'missing', true]);
    expect(await problem(await use(cookie, '/api/v1/courses', { session: 'b'.repeat(32) }))).toEqual([401, 'missing', true]);
    expect(await problem(await use(cookie, '/api/v1/courses', { session: '' }))).toEqual([401, 'missing', true]);
    expect(await problem(await use(cookie, '/api/v1/courses', { host: 'other.instructure.com' }))).toEqual([401, 'changed', true]);
    // Changed by hand, to another host or another session, or in what is sealed (its first character: the last one has bits that say nothing).
    const sealedChanged = cookie.replace(/\.([\w-])([\w-]*)$/, (_, first, rest) => `.${first === 'A' ? 'B' : 'A'}${rest}`);
    const forged = [cookie.replace(HOST, 'other.instructure.com'), cookie.replace(SESSION, 'b'.repeat(32)), sealedChanged, `__Host-courseline-${SESSION}=nonsense`];
    expect(await problem(await use(forged[0], '/api/v1/courses', { host: 'other.instructure.com' }))).toEqual([401, 'unreadable', true]);
    expect(await problem(await use(forged[1], '/api/v1/courses', { session: 'b'.repeat(32) }))).toEqual([401, 'unreadable', true]);
    expect(await problem(await use(forged[2], '/api/v1/courses'))).toEqual([401, 'unreadable', true]);
    expect(await problem(await use(forged[3], '/api/v1/courses'))).toEqual([401, 'unreadable', true]);
    // Without its key the server is at fault, not the sign-in.
    expect(await problem(await ask(`/${HOST}/api/v1/courses`, { env: {}, headers: { Cookie: cookie, 'X-Courseline-Session': SESSION } }))).toEqual([503, 'off', true]);
    expect(sent).toHaveLength(0);
  });

  const renew = (cookie, { env, session = SESSION } = {}) => ask('/session', { env, headers: { 'X-Courseline-Session': session, ...(cookie ? { Cookie: cookie } : {}) } });
  it('is set anew only when asked to, so that no late answer brings it back after signing out', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 1), toFake: ['Date'] });
    const cookie = await signIn();
    vi.setSystemTime(Date.UTC(2026, 5, 1));
    expect((await use(cookie, '/api/v1/courses')).headers.get('set-cookie')).toBeNull();
    const res = await renew(cookie);
    expect([res.status, res.headers.get('set-cookie')]).toEqual([204, expect.stringMatching(/Max-Age=34560000.*HttpOnly/)]);
    expect((await use(res.headers.get('set-cookie').split(';')[0], '/api/v1/courses')).status).toBe(200);
    expect(await problem(await renew(null))).toEqual([401, 'missing', true]);
    expect(await problem(await renew(cookie, { session: 'b'.repeat(32) }))).toEqual([401, 'missing', true]);
  });

  it('is one for each session, and setting one anew takes the others away', async () => {
    const [one, two] = [await signIn(), await signIn({}, 'b'.repeat(32))];
    const both = `${one}; ${two}`;
    for (const session of [SESSION, 'b'.repeat(32)]) expect((await use(both, '/api/v1/courses', { session })).status).toBe(200);
    const set = (await renew(both)).headers.getSetCookie();
    expect(set.map((c) => c.split('=')[0])).toEqual([`__Host-courseline-${SESSION}`, `__Host-courseline-${'b'.repeat(32)}`]);
    expect(set.map((c) => c.includes('Max-Age=0'))).toEqual([false, true]);
  });

  it('moves to a new key when set anew, and is gone when neither key is its own', async () => {
    const cookie = await signIn();
    const env = { TOKEN_KEY: key(2), TOKEN_KEY_OLD: key(1) };
    const request = (c, e) => ask(`/${HOST}/api/v1/courses`, { env: e, headers: { Cookie: c, 'X-Courseline-Session': SESSION } });
    expect((await request(cookie, env)).status).toBe(200);
    const moved = (await renew(cookie, { env })).headers.get('set-cookie').split(';')[0];
    expect((await request(moved, { TOKEN_KEY: key(2) })).status).toBe(200);
    expect(await problem(await request(cookie, { TOKEN_KEY: key(2) }))).toEqual([401, 'unreadable', true]);
  });

  it('keeps the token to the calls on the list when Canvas redirects', async () => {
    const cookie = await signIn();
    const to = (Location) => new Response(null, { status: 302, headers: { ...CANVAS, Location } });
    for (const place of ['/login/session_token', '/api/v1/jwts', '/api/v1/courses/1?access_token=x', 'https://storage.test/x', `https://${HOST}:8443/api/v1/courses/2`]) {
      sent = [];
      answers = [to(place)];
      await use(cookie, '/api/v1/courses/1');
      expect([place, sent[1].headers.get('authorization')]).toEqual([place, null]);
    }
    sent = [];
    answers = [to('/api/v1/courses/2')];
    await use(cookie, '/api/v1/courses/1');
    expect(sent[1].headers.get('authorization')).toBe('Bearer SECRET-TOKEN');
  });
});

describe('signing out', () => {
  const end = (cookie, session = SESSION, env = ENV) => ask('/session', { method: 'DELETE', env, headers: { 'X-Courseline-Session': session, ...(cookie ? { Cookie: cookie } : {}) } });

  it('deletes the cookie, also without a key, but never one of a later sign-in', async () => {
    const cookie = await signIn();
    const gone = await end(cookie);
    expect([gone.status, gone.headers.get('set-cookie')]).toEqual([204, `__Host-courseline-${SESSION}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`]);
    expect((await end(cookie, SESSION, {})).headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await end(cookie, 'b'.repeat(32))).headers.get('set-cookie')).not.toContain(SESSION);
    expect((await end(null)).status).toBe(204);
    for (const odd of ['', 'x; Domain=courseline.app', 'a=b']) {
      const res = await end(cookie, odd);
      expect([res.status, res.headers.get('set-cookie')]).toEqual([400, null]);
    }
  });
});

describe('what a student may get to read', () => {
  it('has a word the app says in their language', async () => {
    const cookie = await signIn();
    const problem = async (res) => [(await res).status, (await res).headers.get('x-courseline-problem'), (await res).headers.get('access-control-expose-headers').includes('X-Courseline-Problem')];
    expect(await problem(post({ host: 'nonsense', token: 'T', session: SESSION }))).toEqual([400, 'address', true]);
    expect(await problem(post({ host: HOST, token: 'a b', session: SESSION }))).toEqual([400, 'token', true]);
    expect(await problem(ask('/nonsense/api/v1/courses'))).toEqual([400, 'address', true]);
    answers = [Response.json({ Status: 0, Answer: [] })];
    expect(await problem(ask('/unknown.test/api/v1/courses'))).toEqual([400, 'address', true]);
    answers = [new Response('other site')];
    expect(await problem(ask(`/${HOST}/api/v1/courses`))).toEqual([502, 'no-canvas', true]);
    expect(await problem(use(cookie, '/api/v1/jwts'))).toEqual([403, 'not-passed-on', true]);
    // Not on what Canvas itself says.
    answers = [Response.json({}, { status: 403, headers: { ...CANVAS, 'X-Courseline-Problem': 'address' } })];
    expect(await problem(use(cookie, '/api/v1/courses'))).toEqual([403, null, true]);
  });
});

describe('what the cookie is not for', () => {
  let cookie;
  beforeEach(async () => {
    cookie = await signIn();
  });
  const refused = async (res) => {
    expect(res.status).toBe(403);
    expect(res.headers.get('x-courseline-session')).toBeNull(); // not "sign in again"
    expect(sent).toHaveLength(0);
  };

  it.each([
    ['POST', '/api/v1/users/self/tokens'],
    ['PUT', '/api/v1/users/self/tokens/1'],
    ['GET', '/api/v1/users/self/tokens/1'],
    ['GET', '/login/session_token'],
    ['GET', '/api/v1/login/session_token'],
    ['POST', '/api/v1/jwts'],
    ['POST', '/api/v1/jwts/refresh'],
    ['POST', '/api/v1/inst_access_tokens'],
    ['GET', '/api/v1/courses/1/external_tools/sessionless_launch'],
    ['GET', '/api/v1/accounts/self/external_tools/sessionless_launch'],
    ['POST', '/api/v1/users/self/observer_pairing_codes'],
    ['POST', '/api/v1/users/self/pandata_events_token'],
    ['POST', '/api/v1/services/kaltura_session'],
    ['PUT', '/api/v1/users/43'],
    ['GET', '/files/1/download'],
  ])('%s %s', async (method, path) => {
    await refused(method === 'GET' ? await use(cookie, path) : await write(cookie, method, path, {}));
  });

  it('refuses other ways to write a path', async () => {
    for (const path of [
      '/api/v1/users/self/files/%2e%2e/tokens',
      '/api/v1/courses/../users/self/tokens',
      '/api/v1/courses/1/pages/..%2f..%2f..%2fjwts',
      '/api/v1/courses/1/pages/a%2Fb',
      '/api/v1/courses/1/pages/a%5Cb',
      '/api/v1/courses/1/pages/%252e%252e',
      '/api/v1/courses/1/pages/a;b',
      '/api/v1/courses/1/pages/a%3Bb',
      '/api/v1/courses/1/pages/a%00',
      '/api/v1/courses/1/pages/%zz',
      '/api/v1//courses',
      '//api/v1/courses',
      '/api/v1/courses/',
      '/API/v1/courses',
      '/api/v1/Courses',
      '/api/v1/courses.json',
      '/api/v1/courses/1.json',
      '/api/v1/courses/1%0a',
      '/api/v1/courses/1/pages\\..\\..\\..\\jwts',
    ]) {
      const res = await use(cookie, path);
      expect([path, res.status, sent.length]).toEqual([path, 403, 0]);
    }
  });

  it('refuses to have the method changed, or another token or person named', async () => {
    for (const name of ['_method', '%5fmethod', 'access_token', 'as_user_id', 'as_user_id%5B%5D', '+access_token', 'a=1;access_token', 'a=1&access%5Ftoken', '[as_user_id]', '%5Baccess_token%5D', ']as_user_id', 'become_user_id', 'me']) {
      const res = await use(cookie, `/api/v1/courses?${name}=x`);
      expect([name, res.status, sent.length]).toEqual([name, 403, 0]);
    }
    await refused(await write(cookie, 'POST', '/api/v1/conversations/1/add_message?_method=PUT', { body: 'x' }));
    for (const name of ['_method', 'access_token', 'as_user_id']) await refused(await write(cookie, 'POST', '/api/v1/conversations', { [name]: 'x' }));
    await refused(await write(cookie, 'POST', '/api/v1/conversations', {}, { 'X-HTTP-Method-Override': 'PUT' }));
    const form = new FormData();
    form.append('_method', 'PUT');
    await refused(await use(cookie, '/api/v1/courses/1/discussion_topics', { method: 'POST', body: form }));
  });

  it('refuses bodies the app does not send: a form, a list, a file where none belongs, a query on a write', async () => {
    const as = (type, body) => use(cookie, '/api/v1/conversations', { method: 'POST', body, headers: { 'Content-Type': type } });
    await refused(await as('application/x-www-form-urlencoded', 'a=1'));
    await refused(await as('text/plain', '{}'));
    await refused(await as('application/json', '[]'));
    await refused(await as('application/json', '{"a":'));
    const form = new FormData();
    form.append('body', 'x');
    await refused(await use(cookie, '/api/v1/conversations', { method: 'POST', body: form }));
    await refused(await write(cookie, 'PUT', '/api/v1/users/self?user[email]=a@evil.test', { user: { name: 'N' } }));
  });

  it('changes of the account only what Courseline has a form for', async () => {
    for (const user of [{ email: 'a@evil.test' }, { name: 'N', email: 'a@evil.test' }, { avatar: { url: 'https://evil.test/' } }, { event: 'suspend' }, 'x']) await refused(await write(cookie, 'PUT', '/api/v1/users/self', { user }));
    await refused(await write(cookie, 'PUT', '/api/v1/users/self', { user: { name: 'N' }, override: 1 }));
    await refused(await use(cookie, '/api/v1/users/self', { method: 'PUT' }));
    for (const body of [{ communication_channel: { type: 'push', token: 'x' } }, { communication_channel: { type: 'email', address: 'a@b.c' }, skip_confirmation: true }]) await refused(await write(cookie, 'POST', '/api/v1/users/self/communication_channels', body));
  });

  it('sends on what it has checked, not what was written', async () => {
    const body = '{"user":{"email":"a@evil.test"},"user":{"name":"N"}}';
    await use(cookie, '/api/v1/users/self', { method: 'PUT', body, headers: { 'Content-Type': 'application/json' } });
    expect(sent[0].body).toBe('{"user":{"name":"N"}}');
  });
});

describe('GraphQL with the cookie', () => {
  const run = async (body, path = '/api/graphql') => {
    const cookie = await signIn();
    const res = await write(cookie, 'POST', path, body);
    return res.status === 200 && sent.length === 1;
  };
  const ok = 'updateMyInboxSettings(input: $input) { errors { message } }';

  it.each([
    'query A($id: ID!, $x: [Int] = [1]) @cached { course(id: $id) { name } }',
    '{ course(id: "1") { mutation: name } }',
    'query { a(text: "} mutation { createToken }") { id } }',
    'fragment F on Course @x(a: {b: 1}) @y { name } query Q @z { a }',
    'fragment F on Course { name } query { course(id: 1) { ...F } }',
    `mutation M($input: UpdateMyInboxSettingsInput!) { ${ok} }`,
    'mutation { m: updateNotificationPreferences(input: {accountId: 1, x: {y: "}"}}) { errors { message } } }',
  ])('passes on %s', async (query) => {
    expect(await run({ query, variables: {} })).toBe(true);
  });

  it.each([
    'mutation { createSubmission(input: {}) { errors { message } } }',
    `mutation { ${ok} createSubmission(input: {}) { id } }`,
    `mutation { updateMyInboxSettings: createSubmission(input: {}) { id } }`,
    `mutation { createSubmission: updateMyInboxSettings(input: {}) { id } deleteX }`,
    `mutation { ...F } fragment F on Mutation { createSubmission(input: {}) { id } }`,
    `mutation { ... on Mutation { createSubmission(input: {}) { id } } }`,
    `mutation @x(a: {b: 1}) { createSubmission(input: {}) { id } }`,
    `mutation M($a: I = {b: "{"}) { createSubmission(input: {}) { id } }`,
    `query A { a } mutation B { ${ok} }`,
    `mutation A { ${ok} } mutation B { createSubmission(input: {}) { id } }`,
    'query A { a } query B { b }',
    'subscription { a }',
    'query A mutation { createSubmission(input: {}) { id } }',
    'query A($a: ID) mutation { createSubmission(input: {}) { id } }',
    'fragment F { a } { b }',
    '{ a } # comment',
    '{ a(b: """x""") }',
    '{ a(b: "x\\") } mutation { createSubmission(input: {}) { id } }',
    '{ a(b: "é") }',
    '{ a } \r mutation { b }',
    '{ a',
    '{ a } }',
    '{ a(b: [1)] }',
    'fragment F on Course { name }',
    '',
  ])('refuses %s', async (query) => {
    expect(await run({ query, variables: {} })).toBe(false);
  });

  it('refuses several at once, a name to choose by, a saved query, and a query in the address', async () => {
    expect(await run([{ query: '{ a }' }])).toBe(false);
    expect(await run({ query: '{ a }', operationName: 'B' })).toBe(false);
    expect(await run({ query: '{ a }', extensions: {} })).toBe(false);
    expect(await run({ query: ['{ a }'] })).toBe(false);
    expect(await run({ query: '{ a }' }, '/api/graphql?query=x')).toBe(false);
    expect(await run({ query: '{ a }' }, '/api/graphql/')).toBe(false);
  });
});
