// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './worker.js';

afterEach(() => vi.unstubAllGlobals());

const HTML = { 'Content-Type': 'text/html; charset=utf-8' };
async function ask(path, answer, init) {
  const sent = vi.fn(async () => answer);
  vi.stubGlobal('fetch', sent);
  return { res: await worker.fetch(new Request(`https://courseline.app${path}`, init)), sent };
}

describe('the Worker in front of the site', () => {
  it('answers a deep link as found, with the app', async () => {
    const { res, sent } = await ask('/courses/123/pages/unit-1', new Response('<app>', { status: 404, headers: HTML }));
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<app>');
    expect(sent.mock.calls[0][1]).toEqual({ cf: { cacheTtlByStatus: { '400-599': 0 } } });
  });

  it('leaves a missing file, a certificate check and other answers as they are', async () => {
    const missing = () => new Response('<app>', { status: 404, headers: HTML });
    expect((await ask('/assets/gone.js', missing())).res.status).toBe(404);
    expect((await ask('/.well-known/acme-challenge/x', missing())).res.status).toBe(404);
    expect((await ask('/courses', missing(), { method: 'POST' })).res.status).toBe(404);
    const moved = await ask('/', new Response(null, { status: 301, headers: { Location: 'https://courseline.app/' } }));
    expect(moved.res.status).toBe(301);
    expect(moved.res.headers.get('location')).toBe('https://courseline.app/');
    expect((await ask('/', new Response('down', { status: 503 }))).res.status).toBe(503);
  });

  it('lets no other site show the app in a frame', async () => {
    const { res } = await ask('/', new Response('<app>', { headers: HTML }));
    expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-type')).toBe(HTML['Content-Type']);
  });
});
