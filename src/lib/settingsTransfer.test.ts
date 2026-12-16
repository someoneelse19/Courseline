import { afterEach, describe, expect, it } from 'vitest';
import { accentVars } from './accent';
import { exportSettings, importSettings, parseSettingsFile, settingsFileName } from './settingsTransfer';

afterEach(() => localStorage.clear());

const roundTrip = () => parseSettingsFile(JSON.stringify(exportSettings()));

describe('exportSettings()', () => {
  it('takes the preferences and per-course pages settings, and leaves out the sign-in and plain state', () => {
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('courseline.accent', '#16a34a');
    localStorage.setItem('courseline.accent-vars', '{}');
    localStorage.setItem('courseline.course-styles', '{"1":{"nickname":"Maths"}}');
    localStorage.setItem('courseline.pages.12', '{"order":["a"],"collapsed":[]}');
    localStorage.setItem('courseline.credentials', '{"token":"secret"}');
    localStorage.setItem('courseline.draft.1.2', '<p>draft</p>');
    localStorage.setItem('courseline.seen', '{}');
    localStorage.setItem('courseline.pages.x', 'nope');
    localStorage.setItem('courseline.a11y', '{"contrast":true}');
    localStorage.setItem('courseline.sync-course-styles', '1');

    const file = exportSettings(localStorage, new Date('2026-12-07T10:00:00Z'));
    expect(file).toMatchObject({ app: 'courseline', kind: 'settings', version: 1, exportedAt: '2026-12-07T10:00:00.000Z' });
    expect(file.settings).toEqual({
      theme: 'dark',
      'courseline.accent': '#16a34a',
      'courseline.course-styles': '{"1":{"nickname":"Maths"}}',
      'courseline.pages.12': '{"order":["a"],"collapsed":[]}',
      'courseline.a11y': '{"contrast":true}',
      'courseline.sync-course-styles': '1',
    });
  });

  it('names the file after the date', () => {
    expect(settingsFileName(new Date('2026-12-07T10:00:00Z'))).toBe('courseline-settings-2026-12-07.json');
  });
});

describe('parseSettingsFile()', () => {
  it('reads back what exportSettings wrote', () => {
    localStorage.setItem('courseline.language', 'es');
    expect(roundTrip()).toEqual({ 'courseline.language': 'es' });
  });

  it('refuses what is not a settings file', () => {
    expect(parseSettingsFile('not json')).toBeNull();
    expect(parseSettingsFile('null')).toBeNull();
    expect(parseSettingsFile('{"app":"courseline","kind":"capture","version":1,"settings":{}}')).toBeNull();
    expect(parseSettingsFile('{"app":"courseline","kind":"settings","version":2,"settings":{}}')).toBeNull();
    expect(parseSettingsFile('{"app":"courseline","kind":"settings","version":1,"settings":[]}')).toBeNull();
  });

  it('drops keys that are not settings and values that are not text', () => {
    const text = JSON.stringify({
      app: 'courseline',
      kind: 'settings',
      version: 1,
      settings: { theme: 'light', 'courseline.credentials': '{"token":"x"}', 'courseline.language': 5 },
    });
    expect(parseSettingsFile(text)).toEqual({ theme: 'light' });
  });
});

describe('importSettings()', () => {
  it('replaces the settings, keeps everything else, and works out the accent palette', () => {
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('courseline.trusted-sites', '["example.com"]');
    localStorage.setItem('courseline.credentials', 'keep me');

    importSettings({ 'courseline.accent': '#16a34a', 'courseline.language': 'pt', 'courseline.credentials': 'evil' });

    expect(localStorage.getItem('theme')).toBeNull();
    expect(localStorage.getItem('courseline.trusted-sites')).toBeNull();
    expect(localStorage.getItem('courseline.language')).toBe('pt');
    expect(localStorage.getItem('courseline.credentials')).toBe('keep me');
    expect(JSON.parse(localStorage.getItem('courseline.accent-vars')!)).toEqual(accentVars('#16a34a'));
  });

  it('clears the palette when the file has no accent or a bad one', () => {
    localStorage.setItem('courseline.accent-vars', '{"--accent-600":"1 2 3"}');
    importSettings({ 'courseline.accent': 'red' });
    expect(localStorage.getItem('courseline.accent')).toBeNull();
    expect(localStorage.getItem('courseline.accent-vars')).toBeNull();
  });
});
