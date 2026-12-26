import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveTokenExpiry, TOKEN_EXPIRY_KEY } from '../lib/tokenExpiry';
import { forgetCookieKey, open, seal, setKeyStore, type SealedCredentials } from '../lib/tokenVault';
import { json } from '../test/fakeFetch';
import { installHosted, PROXY, SCHOOL, testKey, type Hosted } from '../test/hostedProxy';
import { AuthProvider, useAuth } from './AuthContext';

// Several tabs on courseline.app when Canvas refuses the token of one of them: only that sign-in ends.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 }); // settle() says first what is still waiting

const KEY = 'courseline.credentials';
const SAM = '1234~SAMSECRETSECRET';
const ANA = '1234~ANASECRETSECRET';
const REFUSED = 'Canvas rejected the token (invalid, expired, or revoked).';

let h: Hosted;
let revoked: string[];
let mounted: (() => void)[];

const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
/** Until no tab is loading any more; fails, with what the tabs say, if that never comes. */
async function settle() {
  await pause(40);
  const waiting = () => /loading/.test(document.body.textContent ?? '');
  for (let i = 0; i < 400 && waiting(); i++) await pause(20);
  if (waiting()) throw new Error(`Still waiting. The tabs say: ${[...document.body.children].map((tab) => tab.textContent).join(' / ')}`);
  await pause(20);
}

async function tab() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  let auth!: ReturnType<typeof useAuth>;
  function Probe() {
    auth = useAuth();
    return <p>{auth.status}</p>;
  }
  await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
  await settle();
  mounted.push(() => act(() => root.unmount()));
  const does = async (what: () => unknown) => {
    await act(async () => void what());
    await settle();
  };
  return {
    is: () => [auth.status, auth.user?.name ?? null, auth.error],
    login: (token: string) => does(() => auth.login(SCHOOL, token)),
    asks: () => does(() => auth.api?.getCourses().catch(() => undefined)),
  };
}
const sealed = async (token: string) => JSON.stringify(await seal({ baseUrl: SCHOOL, token }));

beforeEach(() => {
  localStorage.clear();
  for (const [k, v] of Object.entries({ VITE_CANVAS_BASE_URL: '', VITE_CANVAS_API_TOKEN: '', VITE_USE_DEV_PROXY: '', VITE_CANVAS_PROXY_URL: PROXY })) vi.stubEnv(k, v);
  let key: CryptoKey | undefined;
  setKeyStore({ get: async () => key, put: async (k) => void (key = k) });
  revoked = [];
  mounted = [];
  h = installHosted(({ url, headers }) => {
    const token = headers.authorization?.replace('Bearer ', '');
    if (!token || ![SAM, ANA].includes(token) || revoked.includes(token)) return json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401 });
    return /\/users\/self(\/profile)?$/.test(url.pathname) ? json(token === SAM ? { id: 1, name: 'Sam' } : { id: 2, name: 'Ana' }) : json([]);
  });
});
afterEach(() => {
  for (const close of mounted) close();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setKeyStore(null);
  forgetCookieKey();
});

describe('a token Canvas refuses ends only the sign-in it belongs to', () => {
  /** A tab that works with Sam's token itself. */
  const withToken = async () => {
    h.env = {};
    localStorage.setItem(KEY, await sealed(SAM));
    const old = await tab();
    expect(old.is()).toEqual(['authenticated', 'Sam', null]);
    return old;
  };

  it('not a newer one in the cookie, which this tab then goes on with', async () => {
    const old = await withToken();
    h.env = { TOKEN_KEY: testKey(7) };
    const other = await tab();
    await other.login(ANA);
    saveTokenExpiry('2027-01-31');
    const saved = localStorage.getItem(KEY);
    revoked = [SAM];
    h.asked = [];
    await old.asks();
    expect([localStorage.getItem(KEY), h.jar.size]).toEqual([saved, 1]);
    expect(h.asked.filter((r) => r.method === 'DELETE')).toEqual([]);
    expect(localStorage.getItem(TOKEN_EXPIRY_KEY)).not.toBeNull(); // that belongs to Ana's token
    expect(old.is()).toEqual(['authenticated', 'Ana', null]);
    await other.asks();
    expect(other.is()).toEqual(['authenticated', 'Ana', null]);
    expect((await tab()).is()).toEqual(['authenticated', 'Ana', null]); // a reload
  });

  it('nor a newer one that is a sealed token', async () => {
    const old = await withToken();
    const other = await sealed(ANA);
    localStorage.setItem(KEY, other);
    revoked = [SAM];
    await old.asks();
    expect(localStorage.getItem(KEY)).toBe(other);
    expect((await open(JSON.parse(other) as SealedCredentials))?.token).toBe(ANA);
    expect(old.is()).toEqual(['authenticated', 'Ana', null]);
    expect((await tab()).is()).toEqual(['authenticated', 'Ana', null]); // a reload
  });

  it('nor when the refused one was in the cookie too', async () => {
    const old = await tab();
    await old.login(SAM);
    const other = await sealed(ANA); // signed in elsewhere, where the cookie could not be kept; Sam's is still there
    localStorage.setItem(KEY, other);
    revoked = [SAM];
    await old.asks();
    expect(localStorage.getItem(KEY)).toBe(other);
    expect(old.is()).toEqual(['authenticated', 'Ana', null]);
  });

  it('its own is deleted, sealed anew by another tab or not', async () => {
    for (const again of [false, true]) {
      revoked = [];
      const old = await withToken();
      if (again) localStorage.setItem(KEY, await sealed(SAM));
      revoked = [SAM];
      await old.asks();
      expect([old.is(), localStorage.getItem(KEY)]).toEqual([['unauthenticated', null, REFUSED], null]);
    }
  });

  it('its own in the cookie is deleted, with the cookie', async () => {
    const t = await tab();
    await t.login(SAM);
    revoked = [SAM];
    await t.asks();
    expect([t.is(), localStorage.getItem(KEY), h.jar.size]).toEqual([['unauthenticated', null, REFUSED], null, 0]);
  });
});
