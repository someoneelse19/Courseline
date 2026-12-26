import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemePicker } from '../pages/SettingsPage';
import { accentVars } from '../lib/accent';
import { ThemeProvider } from './ThemeContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
let deviceDark = false;
const listeners = new Set<() => void>();
const device = (dark: boolean) =>
  act(async () => {
    deviceDark = dark;
    listeners.forEach((l) => l());
  });
const show = () => act(async () => root.render(<ThemeProvider><ThemePicker /></ThemeProvider>));
const pick = (label: string) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!.click());
const picked = () => host.querySelector('[aria-pressed="true"]')?.textContent;
const isDark = () => document.documentElement.classList.contains('dark');

beforeEach(() => {
  localStorage.clear();
  deviceDark = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('prefers-color-scheme: dark') && deviceDark;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
  vi.unstubAllGlobals();
});

describe('the theme', () => {
  it('follows the device while nothing is picked, and saves nothing', async () => {
    await show();
    expect([picked(), isDark()]).toEqual(['Automatic', false]);
    await device(true);
    expect([picked(), isDark(), localStorage.getItem('theme')]).toEqual(['Automatic', true, null]);
  });

  it('keeps what is picked whatever the device does, until Automatic is picked again', async () => {
    await show();
    await pick('Light');
    await device(true);
    expect([picked(), isDark(), localStorage.getItem('theme')]).toEqual(['Light', false, 'light']);
    await pick('Dark');
    await device(false);
    expect([isDark(), localStorage.getItem('theme')]).toEqual([true, 'dark']);
    await pick('Automatic');
    expect([isDark(), localStorage.getItem('theme')]).toEqual([false, null]);
  });

  it('keeps a light or dark saved before, and takes anything else for Automatic', async () => {
    localStorage.setItem('theme', 'dark');
    await show();
    expect([picked(), isDark()]).toEqual(['Dark', true]);
    await act(async () => root.unmount());
    localStorage.setItem('theme', 'blue');
    root = createRoot(host);
    await show();
    expect([picked(), isDark()]).toEqual(['Automatic', false]);
  });
});

it('replaces a palette saved by an older version, which index.html paints first', async () => {
  const old = { ...accentVars('#16a34a'), '--accent-600': '22 163 74' };
  localStorage.setItem('courseline.accent', '#16a34a');
  localStorage.setItem('courseline.accent-vars', JSON.stringify(old));
  document.documentElement.style.setProperty('--accent-600', old['--accent-600']);
  await show();
  expect(JSON.parse(localStorage.getItem('courseline.accent-vars')!)).toEqual(accentVars('#16a34a'));
  expect(document.documentElement.style.getPropertyValue('--accent-600')).toBe(accentVars('#16a34a')['--accent-600']);
});
