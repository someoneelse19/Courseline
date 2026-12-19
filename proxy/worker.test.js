// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './worker.js';

afterEach(() => vi.unstubAllGlobals());

const CANVAS = { 'x-request-context-id': 'r1' };
/** Answers each request in turn and records what the Worker sent. */
function upstream(...answers) {
  const sent = [];
  vi.stubGlobal('fetch', async (url, init) => {
    sent.push({ url: String(url), method: init.method, headers: new Headers(init.headers) });
    return answers[sent.length - 1];
  });
  return sent;
}
const ask = (path, { origin = 'https://courseline.app', ...init } = {}) =>
  worker.fetch(new Request(`https://api.courseline.app${path}`, { ...init, headers: { ...(origin ? { Origin: origin } : {}), 'User-Agent': 'Browser/1', ...init.headers } }));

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
    const res = await ask('/example.com/api/v1/x');
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('other site');
  });

  it('drops Canvas’s cookies and adds the CORS headers', async () => {
    upstream(Response.json([], { headers: { ...CANVAS, 'Set-Cookie': 'session=1', Link: '<https://school.test/x>; rel="next"' } }));
    const res = await ask('/school.test/api/v1/courses');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('link')).toContain('rel="next"');
    expect(res.headers.get('access-control-allow-origin')).toBe('https://courseline.app');
  });
});
