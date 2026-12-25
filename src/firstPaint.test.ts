import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { exportSettings, importSettings, parseSettingsFile } from './lib/settingsTransfer';

// The inline script in index.html runs before the app: it moves settings saved under the old product name, then
// applies the saved theme and accent before first paint. This runs that exact script.
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8'); // tests run from the project root
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];
const run = () => new Function(script)();
const CHECKED = 'courseline.theme-checked';
const isDark = () => document.documentElement.classList.contains('dark');

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
  vi.unstubAllGlobals();
});

describe('index.html first-paint script', () => {
  it('moves better-canvas.* settings to courseline.* and removes the old keys', () => {
    localStorage.setItem('better-canvas.credentials', '{"baseUrl":"https://school.test","token":"T"}');
    localStorage.setItem('better-canvas.pages.12', '{"order":["a"],"collapsed":[]}');
    localStorage.setItem('theme', 'light');
    localStorage.setItem(CHECKED, '1');
    run();
    expect(localStorage.getItem('courseline.credentials')).toBe('{"baseUrl":"https://school.test","token":"T"}');
    expect(localStorage.getItem('courseline.pages.12')).toBe('{"order":["a"],"collapsed":[]}');
    expect(localStorage.getItem('better-canvas.credentials')).toBeNull();
    expect(localStorage.getItem('better-canvas.pages.12')).toBeNull();
    expect(localStorage.getItem('theme')).toBe('light'); // never had the prefix
  });

  it('never overwrites a setting already saved under the new name', () => {
    localStorage.setItem('courseline.accent', '#16a34a');
    localStorage.setItem('better-canvas.accent', '#dc2626');
    run();
    expect(localStorage.getItem('courseline.accent')).toBe('#16a34a');
    expect(localStorage.getItem('better-canvas.accent')).toBeNull();
  });

  it('follows the device unless light or dark was picked', () => {
    localStorage.setItem(CHECKED, '1');
    vi.stubGlobal('matchMedia', () => ({ matches: true })); // a dark one
    const dark = (saved: string | null) => {
      document.documentElement.className = '';
      if (saved) localStorage.setItem('theme', saved);
      run();
      return document.documentElement.classList.contains('dark');
    };
    expect([dark(null), dark('light'), dark('dark'), dark('blue')]).toEqual([true, false, true, true]);
  });

  it('applies a migrated accent palette and the dark theme in the same pass', () => {
    localStorage.setItem('better-canvas.accent-vars', JSON.stringify({ '--accent-600': '22 163 74' }));
    localStorage.setItem('theme', 'dark');
    run();
    expect(document.documentElement.style.getPropertyValue('--accent-600')).toBe('22 163 74');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

describe('a theme saved before Automatic existed', () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const device = (dark: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: dark, addEventListener: () => {}, removeEventListener: () => {} }));
  const saved = () => {
    try {
      return localStorage.getItem('theme');
    } catch {
      return 'blocked';
    }
  };
  /** A visit: the script, then the app. Says what was painted first, what the app made of it, and what is saved. */
  const visit = async () => {
    document.documentElement.className = '';
    run();
    const first = isDark();
    let choice = '';
    const App = () => ((choice = useTheme().choice), null);
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(ThemeProvider, null, createElement(App))));
    const then = isDark();
    act(() => root.unmount());
    return { first, then, choice, saved: saved() };
  };

  it.each([true, false])('is dropped when it is the same as the device (dark: %s), with nothing changing on screen', async (dark) => {
    device(dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
    expect(await visit()).toEqual({ first: dark, then: dark, choice: 'auto', saved: null });
    device(!dark); // from now on it follows
    expect(await visit()).toEqual({ first: !dark, then: !dark, choice: 'auto', saved: null });
  });

  it.each([true, false])('stays when it is not the same as the device (dark: %s), also once they agree', async (dark) => {
    device(dark);
    const other = dark ? 'light' : 'dark';
    localStorage.setItem('theme', other);
    expect(await visit()).toEqual({ first: !dark, then: !dark, choice: other, saved: other });
    device(!dark);
    expect(await visit()).toEqual({ first: !dark, then: !dark, choice: other, saved: other });
  });

  it('is looked at once: one picked later stays, also when it is the same as the device', async () => {
    device(true);
    expect(await visit()).toEqual({ first: true, then: true, choice: 'auto', saved: null });
    expect(localStorage.getItem(CHECKED)).toBe('1');
    localStorage.setItem('theme', 'dark');
    expect(await visit()).toEqual({ first: true, then: true, choice: 'dark', saved: 'dark' });
  });

  it('is looked at once for all tabs: a second one leaves alone what was picked in the first', async () => {
    device(false);
    localStorage.setItem('theme', 'light');
    run(); // the first tab
    localStorage.setItem('theme', 'light'); // picked in it
    expect(await visit()).toEqual({ first: false, then: false, choice: 'light', saved: 'light' });
  });

  it('is kept from a settings file, old or new, as a choice', async () => {
    device(true);
    localStorage.setItem('theme', 'dark');
    const file = JSON.stringify(exportSettings()); // from before
    await visit();
    expect(localStorage.getItem('theme')).toBeNull();
    importSettings(parseSettingsFile(file)!);
    expect(await visit()).toEqual({ first: true, then: true, choice: 'dark', saved: 'dark' });
    expect(JSON.stringify(exportSettings())).not.toContain(CHECKED); // of this browser, not a setting
  });

  it('is left alone when the mark cannot be saved', async () => {
    device(true);
    localStorage.setItem('theme', 'dark');
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    expect(await visit()).toEqual({ first: true, then: true, choice: 'dark', saved: 'dark' });
    full.mockRestore();
  });

  it('with storage blocked, the first paint and the app both follow the device', async () => {
    device(true);
    const blocked = (['getItem', 'setItem', 'removeItem', 'key'] as const).map((name) =>
      vi.spyOn(Storage.prototype, name).mockImplementation(() => {
        throw new Error('blocked');
      }),
    );
    const seen = await visit();
    blocked.forEach((b) => b.mockRestore());
    expect(seen).toEqual({ first: true, then: true, choice: 'auto', saved: 'blocked' });
  });
});
