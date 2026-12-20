// @vitest-environment node
import { describe, expect, it } from 'vitest';
import worker from './worker.js';

/** Workers KV, as much of it as the Worker uses. */
function kv() {
  const data = new Map();
  return {
    data,
    get: async (key) => (data.has(key) ? JSON.parse(data.get(key).value) : null),
    put: async (key, value, options) => void data.set(key, { value, options }),
    list: async ({ prefix, limit }) => ({ keys: [...data.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((name) => ({ name })) }),
  };
}
const REPORT = { version: 'abc1234', screen: '/courses/#', message: 'TypeError: x is undefined', stack: 'at f (index.js:1:2)', browser: 'Browser/1', language: 'en' };
const send = (env, body, { origin = 'https://courseline.app', method = 'POST' } = {}) =>
  worker.fetch(
    new Request('https://reports.courseline.app/', {
      method,
      headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': '203.0.113.9' },
      body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    }),
    env,
  );

describe('the crash reports Worker', () => {
  it('keeps a report’s known fields for 90 days, and nothing about who sent it', async () => {
    const env = { REPORTS: kv() };
    const res = await send(env, { ...REPORT, user: 'someone', stack: 'x'.repeat(9000) });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://courseline.app');
    const [[key, { value, options }]] = env.REPORTS.data;
    expect(key).toMatch(/^\d{4}-\d\d-\d\d:[0-9a-f]{16}$/);
    expect(JSON.parse(value)).toEqual({ ...REPORT, stack: 'x'.repeat(4000), times: 1 });
    expect(value).not.toContain('203.0.113.9');
    expect(options).toEqual({ expirationTtl: 90 * 24 * 3600 });
  });

  it('counts the same crash instead of keeping it again', async () => {
    const env = { REPORTS: kv() };
    await send(env, REPORT);
    await send(env, { ...REPORT, browser: 'Browser/2' });
    await send(env, { ...REPORT, message: 'Error: other' });
    expect([...env.REPORTS.data.values()].map((v) => JSON.parse(v.value).times)).toEqual([2, 1]);
  });

  it('takes reports from Courseline’s own pages only, and only reports', async () => {
    const env = { REPORTS: kv() };
    expect((await send(env, REPORT, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await send(env, REPORT, { origin: null })).status).toBe(403);
    expect((await send(env, null, { method: 'GET' })).status).toBe(405);
    expect((await send(env, 'not json')).status).toBe(400);
    expect((await send(env, { message: 'only this' })).status).toBe(400);
    expect((await send(env, { ...REPORT, stack: 'x'.repeat(30_000) })).status).toBe(413);
    expect((await send(env, null, { method: 'OPTIONS' })).headers.get('access-control-allow-methods')).toBe('POST');
    expect(env.REPORTS.data.size).toBe(0);
  });

  it('stops at 200 different crashes a day', async () => {
    const env = { REPORTS: kv() };
    for (let i = 0; i < 200; i++) await send(env, { ...REPORT, message: `Error: ${i}` });
    expect((await send(env, { ...REPORT, message: 'Error: one more' })).status).toBe(429);
    expect((await send(env, { ...REPORT, message: 'Error: 0' })).status).toBe(204); // one it has is still counted
  });
});
