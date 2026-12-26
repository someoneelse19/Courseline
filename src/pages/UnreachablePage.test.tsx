import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { draftKeys, draftOwner, saveDraft } from '../lib/editorHtml';
import { saveUserId } from '../lib/savedUser';
import { forgetCookieKey, setKeyStore } from '../lib/tokenVault';
import { canvasPath, routes } from '../test/fakeCanvas';
import { installFetch, json, type Call } from '../test/fakeFetch';

// Opening the app with a saved token while Canvas cannot be asked about it.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'courseline.credentials';
const PROFILE = '/api/v1/users/self/profile';
type Answer = 'offline' | 'server' | 'limit' | 'unclear' | 'expired' | 'ok' | 'hangs';

let answer: Answer;
let asked: number;
let late: ((r: Response) => void)[]; // answers the checks that hang
let address: string;
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

const answers: Record<Exclude<Answer, 'ok'>, () => Response | Promise<Response>> = {
  offline: () => Promise.reject(new TypeError('Failed to fetch')),
  server: () => json({}, { status: 502 }),
  limit: () => json({ message: '403 Forbidden (Rate Limit Exceeded)' }, { status: 403 }),
  unclear: () => json({ status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] }, { status: 401 }),
  expired: () => json({ errors: [{ message: 'Expired access token.' }] }, { status: 401 }),
  hangs: () => new Promise((done) => late.push(done)),
};

function Address() {
  address = useLocation().pathname;
  return null;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  localStorage.clear();
  localStorage.setItem(KEY, JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  let key: CryptoKey | undefined;
  setKeyStore({ get: async () => key, put: async (k) => void (key = k) });
  asked = 0;
  late = [];
  installFetch((c: Call) => {
    const p = canvasPath(c.url);
    if (p === PROFILE) asked++;
    if (answer !== 'ok') return answers[answer]() as Response;
    return p in routes ? json(routes[p]) : undefined;
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setKeyStore(null);
  forgetCookieKey();
});

const realTimeout = setTimeout; // the tests replace it
/** In small steps: React draws, and sets its next timers, at the end of each. */
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 250) await act(async () => void (await vi.advanceTimersByTimeAsync(Math.min(left, 250))));
  await act(() => new Promise((r) => setImmediate(r))); // the browser's cryptography is not on the fake clock
};
/** Until `test` holds: how long an answer takes to be read depends on the computer. The clock of the tests hardly moves. */
const until = async (test: () => boolean, what: string) => {
  for (let i = 0; i < 300; i++) {
    if (test()) return;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await new Promise((r) => realTimeout(r, 10));
    });
  }
  throw new Error(`Never: ${what}. The page says: ${host.textContent}`);
};
const open = async (first: Answer, at = '/courses') => {
  answer = first;
  await act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[at]}>
            <LanguageProvider>
              <PullProvider>
                <Address />
                <App />
              </PullProvider>
            </LanguageProvider>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>,
    ),
  );
  await wait(20);
};
const button = (label: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === label);
const press = async (label: string) => {
  await act(async () => button(label)!.click());
  await wait(20);
};
const online = () => act(async () => void window.dispatchEvent(new Event('online')));
const lookAgain = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));
const here = () => host.textContent!.includes('You are still signed in');
const form = () => !!host.querySelector('input[type=password]');
const inApp = () => !!host.querySelector('nav');
const rejected = () => !!host.querySelector('[role=alert]')?.textContent?.includes('Canvas rejected the token');
const type = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('opening the app when Canvas cannot be asked about the saved token', () => {
  it.each(['offline', 'server', 'limit', 'unclear'] as const)('%s: says the student is still signed in, and keeps the token', async (why) => {
    await open(why);
    expect(here()).toBe(true);
    expect(form()).toBe(false);
    expect(host.textContent!.includes('Only Canvas could not be reached')).toBe(why === 'offline');
    expect(host.textContent).toContain('Canvas address: school.test');
    expect(host.textContent).not.toContain('Your Canvas address');
    await vi.waitFor(() => expect(localStorage.getItem(KEY)).not.toBeNull());
  });

  it('Try again waits on the same screen, then opens the page the student wanted', async () => {
    await open('offline');
    await press('Try again');
    expect(here()).toBe(true);
    expect(button('Checking…')!.getAttribute('aria-disabled')).toBe('true'); // failed at once, but shown for a moment
    await press('Checking…');
    expect(asked).toBe(2);
    await wait(700);
    expect(button('Try again')!.getAttribute('aria-disabled')).toBeNull();
    expect(asked).toBe(2);
    answer = 'ok';
    await press('Try again');
    expect(inApp()).toBe(true);
    expect(address).toBe('/courses');
  });

  it('a token rejected on a later try: the sign-in form, with the reason', async () => {
    await open('server');
    answer = 'expired';
    await press('Try again');
    await wait(700);
    expect(form()).toBe(true);
    expect(host.querySelector('[role=alert]')!.textContent).toContain('Canvas rejected the token');
    await vi.waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
  });

  it('tries by itself when the connection is back, or the app is looked at again', async () => {
    await open('offline');
    await wait(10_000);
    expect(asked).toBe(1); // not without a reason
    answer = 'ok';
    await online();
    await wait(20);
    expect(inApp()).toBe(true);
    expect(asked).toBe(2);
  });

  it('does not flood Canvas: twice at most for one event, five seconds apart, and one check at a time', async () => {
    await open('offline');
    for (let i = 0; i < 20; i++) await lookAgain();
    await online();
    await wait(4_000);
    expect(asked).toBe(1);
    await wait(2_000);
    expect(asked).toBe(2);
    await wait(6_000);
    expect(asked).toBe(3);
    await wait(120_000);
    expect(asked).toBe(3);
    answer = 'hangs';
    await press('Try again');
    for (let i = 0; i < 5; i++) await lookAgain();
    await wait(14_000);
    expect(asked).toBe(4);
  });

  it('a check that never answers: after 15 seconds the screen, and Try again works', async () => {
    await open('hangs');
    await wait(14_000);
    expect(here()).toBe(false);
    await wait(1_500);
    expect(host.textContent).toContain('Only Canvas could not be reached');
    await press('Try again');
    await wait(14_000);
    expect(button('Checking…')).toBeDefined();
    await wait(1_500);
    expect(button('Try again')!.getAttribute('aria-disabled')).toBeNull();
    answer = 'ok';
    await press('Try again');
    expect(inApp()).toBe(true);
  });

  it('a late good answer lets the student in, also while another try is waiting', async () => {
    await open('hangs');
    await wait(16_000);
    await press('Try again');
    answer = 'ok';
    await act(async () => late[0](json(routes[PROFILE])));
    await until(inApp, 'the app');
    expect(address).toBe('/courses');
    await wait(20_000);
    expect(inApp()).toBe(true); // the other try's limit says nothing any more
  });

  it('a late good answer does not take away the form for another token', async () => {
    await open('hangs');
    await wait(16_000);
    await press('Sign in with another token');
    await act(async () => late[0](json(routes[PROFILE])));
    await wait(20);
    expect(form()).toBe(true);
    await press('Back');
    expect(here()).toBe(true);
  });

  it('Try again keeps the focus, so that Enter works again after a failed try', async () => {
    await open('offline');
    const again = button('Try again')!;
    again.focus();
    await press('Try again');
    expect(button('Checking…')).toBe(again);
    expect(again.disabled).toBe(false); // a browser takes the focus from a disabled button
    await wait(700);
    expect(document.activeElement).toBe(again);
  });

  it('a late rejection while another token is being typed: the reason in the same form, with what was typed', async () => {
    await open('hangs');
    await wait(16_000);
    await press('Sign in with another token');
    const url = host.querySelector<HTMLInputElement>('input[placeholder^="https"]')!;
    const token = host.querySelector<HTMLInputElement>('input[type=password]')!;
    await type(url, 'https://other.test');
    await type(token, 'New');
    token.focus();
    await act(async () => late[0](answers.expired() as Response));
    await until(rejected, 'the form with the reason');
    expect([url.isConnected, url.value, token.value, document.activeElement]).toEqual([true, 'https://other.test', 'New', token]);
    expect(button('Back')).toBeUndefined(); // no saved token to go back to
    answer = 'ok';
    await press('Sign in');
    expect(inApp()).toBe(true);
  });

  it('a late rejection gives the form with the reason', async () => {
    await open('hangs');
    await wait(16_000);
    await act(async () => late[0](answers.expired() as Response));
    await until(rejected, 'the form with the reason');
    expect(form()).toBe(true);
  });

  it('a typed token that gets no answer: the form with the error after the same time', async () => {
    localStorage.removeItem(KEY);
    await open('hangs');
    await type(host.querySelector<HTMLInputElement>('input[placeholder^="https"]')!, 'https://school.test');
    await type(host.querySelector<HTMLInputElement>('input[type=password]')!, 'N');
    await press('Sign in');
    await wait(14_000);
    expect(form()).toBe(false);
    await wait(1_500);
    expect(form()).toBe(true);
    expect(host.querySelector('[role=alert]')!.textContent).toContain('Could not reach Canvas');
    answer = 'ok';
    await act(async () => late[0](json(routes[PROFILE])));
    await until(inApp, 'the app');
  });

  it('waits a minute after the rate limit', async () => {
    await open('limit');
    await online();
    await wait(55_000);
    expect(asked).toBe(1);
    await wait(6_000);
    expect(asked).toBe(2);
    await wait(180_000);
    expect(asked).toBe(2);
  });

  it('another token: the form has a way back, and the saved token goes only when a new one is entered', async () => {
    await open('offline');
    await press('Sign in with another token');
    expect(form()).toBe(true);
    answer = 'ok';
    await online();
    await wait(10_000);
    expect(form()).toBe(true); // not taken away while typing
    answer = 'offline';
    await press('Back');
    expect(here()).toBe(true);
    await vi.waitFor(() => expect(localStorage.getItem(KEY)).not.toBeNull());

    await press('Sign in with another token');
    await type(host.querySelector<HTMLInputElement>('input[placeholder^="https"]')!, 'https://typo.test');
    await type(host.querySelector<HTMLInputElement>('input[type=password]')!, 'N');
    await press('Sign in');
    expect(form()).toBe(true); // a typed address may be wrong: the form, with the error
    expect(host.querySelector('[role=alert]')!.textContent).toContain('Could not reach Canvas');
    expect(button('Back')).toBeUndefined();
  });

  it("logs out without a connection, asking about this student's drafts and not another's", async () => {
    saveUserId(42);
    const mine = draftOwner('https://school.test', 42);
    const other = draftOwner('https://school.test', 7);
    saveDraft(mine, 1, 2, '<p>mine</p>');
    saveDraft(other, 1, 2, '<p>theirs</p>');
    await open('offline');
    await press('Log out');
    expect(document.body.textContent).toContain('You have 1 unsent draft');
    await press('Delete them and log out');
    expect(form()).toBe(true);
    expect(host.querySelector('[role=alert]')).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(draftKeys(mine)).toEqual([]);
    expect(draftKeys(other)).toHaveLength(1);
  });

  it('remembers whose token it is once Canvas has answered, until logging out', async () => {
    await open('ok');
    expect(localStorage.getItem('courseline.user')).toBe('42');
    await act(async () => host.querySelector<HTMLButtonElement>('button[title="Log out"]')!.click());
    expect(localStorage.getItem('courseline.user')).toBeNull();
  });
});
