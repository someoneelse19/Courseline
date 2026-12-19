// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './worker.js';

afterEach(() => vi.unstubAllGlobals());

const CANVAS = { 'x-request-context-id': 'r1' };
// What DNS says: school.test is a school's own address for its Canvas at Instructure; the others are not Canvas.
const CNAMES = { 'school.test': 'school-vanity.instructure.com.', 'fake.test': 'instructure.com.evil.test.' };
let lookups = [];
/** Answers DNS lookups from CNAMES, and each other request in turn, recording what the Worker sent. */
function upstream(...answers) {
  const sent = [];
  lookups = [];
  vi.stubGlobal('fetch', async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'cloudflare-dns.com') {
      const name = u.searchParams.get('name');
      lookups.push(name);
      if (name === 'dnsdown.test') return new Response('', { status: 503 });
      const alias = CNAMES[name] ? [{ name, type: 5, TTL: 300, data: CNAMES[name] }] : [];
      return Response.json({ Status: 0, Answer: [...alias, { name, type: 1, TTL: 60, data: '203.0.113.1' }] });
    }
    sent.push({ url: String(url), method: init.method, headers: new Headers(init.headers) });
    return answers[sent.length - 1];
  });
  return sent;
}
const ask = (path, { origin = 'https://courseline.app', env, ...init } = {}) =>
  worker.fetch(new Request(`https://api.courseline.app${path}`, { ...init, headers: { ...(origin ? { Origin: origin } : {}), 'User-Agent': 'Browser/1', ...init.headers } }), env);

describe('the Canvas proxy', () => {
  it('follows a file to storage with the browser’s User-Agent (Canvas refuses requests without one) and without the token', async () => {
    const sent = upstream(
      new Response(null, { status: 302, headers: { ...CANVAS, Location: 'https://storage.test/a.pdf?token=signed' } }),
      new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } }),
    );
    const res = await ask('/school.test/files/1/download', { headers: { Authorization: 'Bearer secret', Accept: '*/*' } });
    expect(await res.text()).toBe('%PDF');
    expect(sent[0].headers.get('authorization')).toBe('Bearer secret');
    expect(sent[1].url).toBe('https://storage.test/a.pdf?token=signed');
    expect(sent[1].headers.get('user-agent')).toBe('Browser/1');
    expect(sent[1].headers.get('authorization')).toBeNull();
  });

  it('keeps the token on a redirect within the same Canvas', async () => {
    const sent = upstream(new Response(null, { status: 302, headers: { ...CANVAS, Location: '/api/v1/files/2' } }), Response.json({ id: 2 }, { headers: CANVAS }));
    await ask('/school.test/api/v1/files/1', { headers: { Authorization: 'Bearer secret' } });
    expect(sent[1].headers.get('authorization')).toBe('Bearer secret');
  });

  it('serves only Courseline’s own pages', async () => {
    const sent = upstream();
    expect((await ask('/school.test/api/v1/courses', { origin: 'https://evil.test' })).status).toBe(403);
    expect((await ask('/school.test/api/v1/courses', { origin: null })).status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('sends nothing to addresses that cannot be Canvas, or to paths the app does not use', async () => {
    const sent = upstream();
    for (const host of ['127.0.0.1', 'localhost', 'api.courseline.app', 'school.test:8443', 'printer.local']) expect((await ask(`/${host}/api/v1/courses`)).status).toBe(400);
    expect((await ask('/school.test/login/oauth2/token')).status).toBe(403);
    expect((await ask('/school.test/api/../login')).status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('passes on nothing from a site that does not answer like Canvas', async () => {
    upstream(new Response('other site'));
    const res = await ask('/school.test/api/v1/x');
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('other site');
  });

  it('sends nothing to a host that DNS does not tie to Instructure, whatever the Origin header says', async () => {
    const sent = upstream();
    for (const host of ['example.com', 'fake.test', 'instructure.com.evil.test', 'evilinstructure.com']) {
      const res = await ask(`/${host}/api/v1/x`, { method: 'POST', body: 'x', headers: { Authorization: 'Bearer secret' } });
      expect(res.status).toBe(400);
    }
    // DNS not answering is not a yes.
    expect((await ask('/dnsdown.test/api/v1/x')).status).toBe(502);
    expect(sent).toHaveLength(0);
  });

  it('knows an instructure.com address without a lookup, and looks a school’s own address up once', async () => {
    const ok = () => Response.json([], { headers: CANVAS });
    upstream(ok(), ok(), ok());
    expect((await ask('/myschool.instructure.com/api/v1/courses')).status).toBe(200);
    expect(lookups).toEqual([]);
    vi.useFakeTimers({ now: Date.now() + 3_600_000 }); // past what earlier tests looked up
    try {
      await ask('/school.test/api/v1/courses');
      await ask('/school.test/api/v1/users/self');
    } finally {
      vi.useRealTimers();
    }
    expect(lookups).toEqual(['school.test']);
  });

  it('serves a local dev page only where DEV_ORIGIN says so', async () => {
    const origin = 'http://localhost:5173';
    upstream(Response.json([], { headers: CANVAS }));
    expect((await ask('/school.test/api/v1/courses', { origin })).status).toBe(403);
    expect((await ask('/school.test/api/v1/courses', { origin, env: { DEV_ORIGIN: origin } })).status).toBe(200);
  });

  it('drops Canvas’s cookies and adds the CORS headers', async () => {
    upstream(Response.json([], { headers: { ...CANVAS, 'Set-Cookie': 'session=1', Link: '<https://school.test/x>; rel="next"' } }));
    const res = await ask('/school.test/api/v1/courses');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('link')).toContain('rel="next"');
    expect(res.headers.get('access-control-allow-origin')).toBe('https://courseline.app');
  });
});
