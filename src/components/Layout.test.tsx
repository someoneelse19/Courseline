import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { PullProvider } from '../context/PullContext';
import { ThemeProvider } from '../context/ThemeContext';
import { openWelcome, resetWelcome } from '../lib/welcome';
import { canvasPath, routes } from '../test/fakeCanvas';
import { installFetch, json } from '../test/fakeFetch';
import { stubPhone } from '../test/phoneScreen';

// The phone's menu and the tour with a keyboard: where the focus is, and what Tab and Escape do. Against a fake Canvas.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  resetWelcome();
  installFetch((c) => (canvasPath(c.url) in routes ? json(routes[canvasPath(c.url)]) : undefined));
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  // The code of a screen just opened, before the test ends: React warns about what arrives later.
  for (let i = 0; i < 200 && host.querySelector('.animate-spin'); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  act(() => root.unmount());
  host.remove();
  resetWelcome();
  vi.unstubAllGlobals();
});

async function show() {
  await act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter>
            <LanguageProvider>
              <PullProvider>
                <App />
              </PullProvider>
            </LanguageProvider>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>,
    ),
  );
  for (let i = 0; i < 400 && !(host.querySelector('aside') && host.textContent!.includes('Nothing due soon.')); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
}
const aside = () => host.querySelector('aside')!;
const page = () => host.querySelector('main')!.parentElement!;
const menuButton = () => host.querySelector<HTMLElement>('[aria-label="Toggle menu"]')!;
const dashboard = () => host.querySelector<HTMLElement>('[data-tour="dashboard"]')!;
const inert = (el: Element) => el.hasAttribute('inert');
const click = (el: HTMLElement) => act(async () => el.click());
const key = (name: string, more: KeyboardEventInit = {}) => act(async () => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })));

describe("a phone's menu", () => {
  it('is out of reach while closed; open, it has the focus, and Escape gives it back to the button', async () => {
    stubPhone();
    await show();
    expect([inert(aside()), inert(page()), menuButton().getAttribute('aria-expanded')]).toEqual([true, false, 'false']);
    await click(menuButton());
    expect([inert(aside()), inert(page()), menuButton().getAttribute('aria-expanded')]).toEqual([false, true, 'true']);
    expect(document.activeElement).toBe(aside());
    await key('Escape');
    expect([inert(aside()), inert(page())]).toEqual([true, false]);
    expect(document.activeElement).toBe(menuButton());
  });

  it('gives the focus back after one of its links too', async () => {
    stubPhone();
    await show();
    await click(menuButton());
    const link = host.querySelector<HTMLElement>('aside a[href="/calendar"]')!;
    link.focus();
    await click(link);
    expect(inert(aside())).toBe(true);
    expect(document.activeElement).toBe(menuButton());
  });

  it('becomes the sidebar in a wider window, keeping the focus, and stays closed when it is narrow again', async () => {
    const phone = stubPhone();
    await show();
    await click(menuButton());
    dashboard().focus();
    await phone.turn(true);
    expect([inert(aside()), inert(page()), aside().hasAttribute('tabindex')]).toEqual([false, false, false]);
    expect(document.activeElement).toBe(dashboard());
    await key('Escape'); // nothing to close
    expect(document.activeElement).toBe(dashboard());
    await phone.turn(false);
    expect([inert(aside()), inert(page())]).toEqual([true, false]);
  });
});

describe("a phone's top bar", () => {
  const bar = () => host.querySelector('.app-shell header')!;
  const titles = () => [...host.querySelectorAll('h1')].map((h) => [h.textContent, bar().contains(h)]);
  const wait = async (done: () => boolean) => {
    for (let i = 0; i < 400 && !done(); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  };

  it('has the title of the page, and the menu the name of the app', async () => {
    stubPhone();
    await show();
    expect(titles()).toEqual([['Welcome, Sam', true]]);
    expect(bar().textContent).not.toContain('Courseline');
    expect(aside().textContent).toContain('Courseline');
  });

  it("has a course's name and grade, and says the page's own title again after it", async () => {
    stubPhone();
    await show();
    await click(aside().querySelector<HTMLElement>('a[href="/courses/1"]')!);
    await wait(() => titles().some(([name]) => name === 'Biology'));
    expect(titles()).toEqual([['Biology', true]]);
    expect(bar().textContent).toContain('85');
    await click(dashboard());
    await wait(() => titles().some(([name]) => name === 'Welcome, Sam'));
    expect(titles()).toEqual([['Welcome, Sam', true]]);
  });

  it('gives the title back to the page when the phone is turned', async () => {
    const phone = stubPhone();
    await show();
    await phone.turn(true);
    expect(titles()).toEqual([['Welcome, Sam', false]]);
    expect(bar().textContent).toContain('Courseline');
    await phone.turn(false);
    expect(titles()).toEqual([['Welcome, Sam', true]]);
  });

  it('five taps on the title show what the phone says about the keyboard', async () => {
    stubPhone();
    await show();
    const shown = () => document.body.textContent!.includes('h/offTop/--app-top');
    expect(shown()).toBe(false);
    for (let i = 0; i < 5; i++) await click(bar().querySelector('h1')!);
    expect(shown()).toBe(true);
  });

  it('says the part of the app where a page has no title there', async () => {
    stubPhone();
    await show();
    await click(aside().querySelector<HTMLElement>('a[href="/messages"]')!);
    await wait(() => !titles().some(([name]) => name === 'Welcome, Sam'));
    expect(bar().textContent).toContain('Courseline');
    expect(bar().querySelector('h1')).toBeNull();
  });
});

describe('the tour', () => {
  const note = () => host.querySelector<HTMLElement>('[role="dialog"]')!;
  const focused = () => document.activeElement?.textContent;

  it('has the focus on each step, and Tab stays in it', async () => {
    await show();
    await act(async () => openWelcome('tour'));
    expect(focused()).toBe('Next');
    await key('Tab');
    expect(focused()).toBe('End the tour');
    await key('Tab', { shiftKey: true });
    expect(focused()).toBe('Next');
    await click(document.activeElement as HTMLElement);
    expect(note().textContent).toContain('2 of');
    expect(focused()).toBe('Next');
    note().focus(); // a press beside the note
    await key('Tab', { shiftKey: true });
    expect(focused()).toBe('Next');
  });

  it('gives the focus back to what started it, else to where the screen starts', async () => {
    await show();
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    await act(async () => openWelcome('tour'));
    await key('Escape');
    expect(note()).toBeNull();
    expect(document.activeElement).toBe(button);
    button.remove();
    await act(async () => openWelcome('choose'));
    await act(async () => openWelcome('tour'));
    await key('Escape');
    expect(document.activeElement).toBe(dashboard());
  });

  it('on a phone keeps the focus from the menu it opens, and leaves it on the menu button', async () => {
    stubPhone();
    await show();
    await act(async () => openWelcome('tour'));
    expect(inert(aside())).toBe(false);
    expect(focused()).toBe('Next');
    await key('Escape');
    expect(inert(aside())).toBe(true);
    expect(document.activeElement).toBe(menuButton());
  });
});
