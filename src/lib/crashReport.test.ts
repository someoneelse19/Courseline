import { afterEach, describe, expect, it, vi } from 'vitest';
import { crashReport, reportText, screenOf, scrub, sendCrashReport } from './crashReport';

afterEach(() => vi.unstubAllGlobals());

describe('crash reports', () => {
  it('take out tokens, email addresses, queries and long numbers', () => {
    expect(scrub('token 1234~AbCdEfGhIjKl for sam.student+1@mail.school.test')).toBe('token [token] for [email]');
    expect(scrub('at f (https://courseline.app/assets/index-abc.js?x=1:10:20)')).toBe('at f (https://courseline.app/assets/index-abc.js:10:20)');
    expect(scrub('course 4821973 of 12')).toBe('course # of 12');
  });

  it('say which kind of screen, not which course or page', () => {
    expect(screenOf('/courses/123/assignments/456')).toBe('/courses/#/assignments/#');
    expect(screenOf('/courses/123/my-essay-about-me')).toBe('/courses/#/#');
    expect(screenOf('/')).toBe('/');
  });

  it('send only the fields that were shown', async () => {
    const fetch = vi.fn(async (..._: [string, RequestInit]) => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    const report = crashReport(new TypeError('boom'), '/messages/7');
    await sendCrashReport(report, 'https://reports.test/');
    const [, init] = fetch.mock.calls[0];
    expect(JSON.parse(String(init.body))).toEqual(report);
    expect(Object.keys(report).sort()).toEqual(['browser', 'language', 'message', 'screen', 'stack', 'version']);
    expect(init.credentials).toBe('omit');
    for (const value of Object.values(report)) expect(reportText(report)).toContain(value);
    vi.stubGlobal('fetch', async () => new Response(null, { status: 429 }));
    await expect(sendCrashReport(report, 'https://reports.test/')).rejects.toThrow('429');
  });
});
