import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openSavedData, setKeepsData, setRecordStore, type SavedRecord } from '../lib/savedData';
import { savedUserId } from '../lib/savedUser';
import { COOKIE, forgetCookieKey, openText, sealText, setKeyStore } from '../lib/tokenVault';
import { KeepData } from '../pages/SettingsPage/GeneralTab';
import { json } from '../test/fakeFetch';
import { installHosted, PROXY, SCHOOL } from '../test/hostedProxy';
import { settled, watchRequests } from '../test/settled';
import { AuthProvider, useAuth } from './AuthContext';
import { forgetUnusedKey, keysForCopies } from './savedSignIn';

// "Faster start" where the hosted proxy keeps the token: nothing is sealed at the sign-in, so the keys for the copies
// are made after it, and go with it.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const KEY = 'courseline.credentials';
const SAM = '1234~SAMSECRETSECRET';
const ANA = '1234~ANASECRETSECRET';
const ofSam = 'school.instructure.com~1';
const ofAna = 'school.instructure.com~2';

let auth: ReturnType<typeof useAuth>;
let closes: (() => void)[];
let records: Map<string, SavedRecord>;
let slowKey: Promise<void> | null;

function Probe() {
  auth = useAuth();
  return (
    <>
      <p>{auth.status}</p>
      <KeepData />
    </>
  );
}
const pause = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const settle = () => settled(pause, () => [...document.body.children].map((e) => e.textContent ?? '').filter((said) => said.includes('loading')));

/** A page load. Returns what closes it. */
async function load() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
  await settle();
  const close = () => act(() => root.unmount());
  closes.push(close);
  return () => (close(), closes.splice(closes.indexOf(close), 1));
}
const login = async (token: string) => {
  act(() => auth.login(SCHOOL, token));
  await settle();
  expect(auth.status).toBe('authenticated');
};
const logout = async () => {
  act(() => auth.logout());
  await settle();
};
const secret = () => new RegExp(`${COOKIE}=([^;]+)`).exec(document.cookie)?.[1];
/** Saves as a page of this student's does, and waits until that is through or dropped. */
async function keep(owner: string, data: unknown) {
  const saved = openSavedData(owner)!;
  const leave = saved.start();
  await pause(0);
  saved.write('courses', data);
  leave();
  await pause(30);
}
const copy = (owner: string) => openSavedData(owner)!.read('courses');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv('VITE_CANVAS_BASE_URL', '');
  vi.stubEnv('VITE_CANVAS_API_TOKEN', '');
  vi.stubEnv('VITE_USE_DEV_PROXY', '');
  vi.stubEnv('VITE_CANVAS_PROXY_URL', PROXY);
  let key: CryptoKey | undefined;
  slowKey = null;
  setKeyStore({ get: async () => (await slowKey, key), put: async (k) => void (key = k) });
  records = new Map();
  setRecordStore({
    get: async (id) => records.get(id),
    put: async (list, still) => void (still() && list.forEach((r) => records.set(r.id, r))),
    clear: async () => records.clear(),
    prune: async (_time, owner) => [...records.keys()].forEach((id) => !id.startsWith(`${owner}|`) && records.delete(id)),
  });
  closes = [];
  installHosted(({ url, headers }) => {
    const me = { [`Bearer ${SAM}`]: { id: 1, name: 'Sam' }, [`Bearer ${ANA}`]: { id: 2, name: 'Ana' } }[headers.authorization ?? ''];
    if (!me) return json({ errors: [{ message: 'Invalid access token.' }] }, { status: 401 });
    return /\/users\/self(\/profile)?$/.test(url.pathname) ? json(me) : json([]);
  });
  watchRequests();
});
afterEach(() => {
  for (const close of closes) close();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setRecordStore(null);
  setKeyStore(null);
  forgetCookieKey();
});

it('keeps a copy for the next visit, and none after logging out; the next sign-in has a new key', async () => {
  const close = await load();
  expect(secret()).toBeUndefined();
  await login(SAM);
  expect(JSON.parse(localStorage.getItem(KEY)!).v).toBe(3);
  const first = secret();
  expect(first).toBeTruthy();
  await keep(ofSam, ['Biology']);
  close();

  await load();
  expect(secret()).toBe(first);
  expect(await copy(ofSam)).toEqual(['Biology']);
  const old = await sealText('left behind', 'x');

  await logout();
  expect([records.size, secret()]).toEqual([0, undefined]);
  await login(SAM);
  expect(secret()).toBeTruthy();
  expect(secret()).not.toBe(first);
  await expect(openText(old, 'x')).rejects.toThrow();
});

it('makes the keys for a session from before, on the next page load', async () => {
  const close = await load();
  await login(SAM);
  close();
  forgetCookieKey();
  await load();
  await keep(ofSam, ['Biology']);
  expect(await copy(ofSam)).toEqual(['Biology']);
});

it('makes none while the setting is off, and does when it is turned on', async () => {
  setKeepsData(false);
  const close = await load();
  await login(SAM);
  close();
  await load();
  expect(secret()).toBeUndefined();
  await act(async () => document.querySelector<HTMLElement>('[role="switch"], input[type="checkbox"]')!.click());
  await pause(30);
  expect(secret()).toBeTruthy();
  await keep(ofSam, ['Biology']);
  expect(await copy(ofSam)).toEqual(['Biology']);
  await act(async () => document.querySelector<HTMLElement>('[role="switch"], input[type="checkbox"]')!.click());
  expect(records.size).toBe(0);
});

it('keeps nothing of one student while another is signed in, not from a tab that is still open either', async () => {
  await load();
  await login(SAM);
  await keep(ofSam, ['Sam’s']);
  await login(ANA); // without logging out first
  expect(savedUserId()).toBe('2');
  expect(records.size).toBe(0);
  await keep(ofSam, ['Sam’s, late']); // the other tab, with Ana's key there
  expect(records.size).toBe(0);
  await keep(ofAna, ['Ana’s']);
  expect([...records.keys()]).toEqual([`${ofAna}|courses`]);
  expect(await copy(ofSam)).toBeUndefined();
});

it('makes no key once the student has logged out, however late it was', async () => {
  await load();
  await login(SAM);
  forgetCookieKey();
  let go = () => {};
  slowKey = new Promise((r) => (go = r));
  setKeyStore({ get: async () => (await slowKey, undefined), put: async () => {} });
  const making = keysForCopies();
  localStorage.removeItem(KEY); // the log out, in another tab
  go();
  await making;
  expect(secret()).toBeUndefined();
});

it('deletes a key that another tab made in the middle of the log out', async () => {
  let turn: Promise<unknown> = Promise.resolve();
  const request = (_: string, a: unknown, b?: () => Promise<unknown>) => (turn = turn.then((b ?? a) as () => Promise<unknown>));
  vi.stubGlobal('navigator', Object.create(navigator, { locks: { value: { request } } }));
  let go = () => {};
  void request('courseline-seal', async () => {
    await new Promise<void>((r) => (go = r));
    document.cookie = `${COOKIE}=late; Path=/`; // that tab had not seen it yet
  });
  forgetUnusedKey();
  await pause(0);
  go();
  await pause(10);
  expect(secret()).toBeUndefined();
});

it('leaves the key to the sign-in another tab has saved', async () => {
  await load();
  await login(SAM);
  forgetUnusedKey();
  await pause(10);
  expect(secret()).toBeTruthy();
});
