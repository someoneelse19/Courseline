// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { AuthProvider } from '../../context/AuthContext';
import { LanguageProvider } from '../../context/LanguageContext';
import { PullProvider } from '../../context/PullContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { setLanguage } from '../../i18n';
import { canvasPath, routes } from '../../test/fakeCanvas';
import { installFetch, json } from '../../test/fakeFetch';
import { searchSettings, SETTINGS } from './settingsIndex';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// What the Account and Notifications tabs ask for, besides the smoke test's fake Canvas.
const account: Record<string, unknown> = {
  '/api/v1/users/self/profile': { id: 42, name: 'Sam Student', short_name: 'Sam', bio: '' },
  '/api/v1/users/self': { id: 42, name: 'Sam Student', short_name: 'Sam', permissions: { can_update_name: true, can_update_avatar: true } },
  '/api/v1/users/self/communication_channels': [{ id: 1, type: 'email', address: 'sam@school.test', workflow_state: 'active' }],
  '/api/v1/users/self/communication_channels/1/notification_preferences': { notification_preferences: [{ notification: 'new_announcement', category: 'announcement', frequency: 'immediately' }] },
  '/api/v1/users/self/history': [],
  '/api/v1/users/self/user_generated_tokens': [{ id: 1, purpose: 'Courseline', visible_token: 'T...', expires_at: null, last_used_at: null }],
  '/api/graphql': { data: { legacyNode: { c1: true } } },
};

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'T' }));
  localStorage.setItem('courseline.welcome', 'done');
  localStorage.setItem('theme', 'light');
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('hover: hover'), addEventListener: () => {}, removeEventListener: () => {} })); // a computer
  installFetch((c) => {
    const path = canvasPath(c.url);
    return path in account ? json(account[path]) : path in routes ? json(routes[path]) : undefined;
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  setLanguage('en');
});

const show = (at: string) =>
  act(async () =>
    root.render(
      <ThemeProvider>
        <AuthProvider>
          <MemoryRouter initialEntries={[at]}>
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
// Without the Microsoft card, there only with a key in .env while that sign-in is tried out.
const titles = () => [...host.querySelectorAll('main section h2')].map((h) => h.textContent).filter((x) => !x?.startsWith('Microsoft test'));
async function until(ready: () => boolean) {
  for (let i = 0; i < 200 && !ready(); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
}

describe('settings search', () => {
  it.each(['general', 'appearance', 'courses', 'notifications', 'account'])('leads to cards that are in the %s tab', async (tab) => {
    const wanted = [...new Set(SETTINGS.filter((s) => s.tab === tab && s.only !== 'extension').map((s) => s.card ?? s.title))];
    await show(`/settings?tab=${tab}`);
    await until(() => wanted.every((w) => titles().includes(w)));
    // Both ways: every entry has its card, and every card can be found.
    expect(titles().sort()).toEqual(wanted.sort());
  }, 15_000);

  it('opens the tab of the setting chosen and puts the focus on its card', async () => {
    await show('/settings');
    await until(() => titles().includes('Language'));
    const field = host.querySelector<HTMLInputElement>('input[placeholder="Search settings"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'contrast');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'AppearanceHigh contrast')!.click());
    await until(() => document.activeElement?.tagName === 'SECTION');
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Appearance');
    expect(document.activeElement?.querySelector('h2')?.textContent).toBe('Accessibility');
    expect(field.value).toBe('');
  }, 15_000);
});

describe('searchSettings()', () => {
  const found = (query: string, source: 'token' | 'extension' = 'token') => searchSettings(query, source, (tab) => tab).map((s) => s.title);

  it('finds a setting by its name first, then by its labels and other words for it', () => {
    expect(found('course')[0]).toBe('Choose your courses'); // not "Leaving Courseline"
    expect(found('dark')).toEqual(['Theme']);
    expect(found('24')).toEqual(['Clock']);
    expect(found('log out')).toEqual(['How Courseline gets your data']);
    expect(found('  ')).toEqual([]);
    expect(found('zzz')).toEqual([]);
  });

  it('works in the app language, without accents', () => {
    setLanguage('es');
    expect(found('reloj')).toEqual(['Clock']);
    expect(found('boton')).toEqual(['Accent color']);
    expect(found('asignaturas')).toEqual(['Choose your courses']);
  });

  it('leaves the trackpad out on a phone', () => {
    expect(found('trackpad')).toEqual(['Trackpad swipes']);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(found('trackpad')).toEqual([]);
  });

  it('leaves out what the way of signing in does not have', () => {
    expect(found('profile', 'extension')).toEqual([]);
    expect(found('pull')).toEqual([]);
    expect(found('pull', 'extension')).toEqual(['Pull a page']);
  });
});
