import { accentVars, DEFAULT_ACCENT, isHex } from './accent';

// Settings export and import: the student's preferences, kept in this browser's localStorage, written to a JSON file
// and read back, to move them to another browser or keep a backup. The file holds the saved values as they are; each
// context still checks what it reads, so a hand-edited value is ignored there, as any bad saved value is.
//
// Only preferences go in. Never the sign-in (courseline.credentials, the token vault), and not what is only state:
// drafts, what was seen or read, open/closed panels. Add a new setting's key to KEYS (or a per-course key to PATTERNS).

const KEYS = [
  'theme',
  'courseline.language',
  'courseline.accent',
  'courseline.course-styles',
  'courseline.selected-courses',
  'courseline.known-courses', // goes with the selection (components/NewCourses.tsx)
  'courseline.course-order',
  'courseline.trusted-sites',
  'courseline.editor-light-page',
  'courseline.communities.hidden',
  'courseline.communities.kind',
  'courseline.sidebar',
  'courseline.sync-course-styles',
  'courseline.a11y',
  'courseline.clock',
  'courseline.keep-data', // lib/savedData.ts
  'courseline.swipes', // lib/swipeSettings.ts
  'courseline.calendar.hidden', // lib/calendarFilter.ts
  'courseline.calendar.phone', // components/PhoneCalendar/options.ts
];
/** Per-course settings: the order and collapsed sections of a course's Pages list. */
const PATTERNS = [/^courseline\.pages\.\d+$/];

const ACCENT_KEY = 'courseline.accent';
// Not exported: worked out again from the accent on import (see ThemeContext).
const ACCENT_VARS_KEY = 'courseline.accent-vars';

const APP = 'courseline';
const KIND = 'settings';
const VERSION = 1;

export interface SettingsFile {
  app: typeof APP;
  kind: typeof KIND;
  version: number;
  exportedAt: string;
  settings: Record<string, string>;
}

export const isSettingKey = (key: string) => KEYS.includes(key) || PATTERNS.some((p) => p.test(key));

function settingKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && isSettingKey(key)) keys.push(key);
  }
  return keys.sort();
}

/** Every saved setting, ready to write to a file. */
export function exportSettings(storage: Storage = localStorage, now = new Date()): SettingsFile {
  const settings: Record<string, string> = {};
  for (const key of settingKeys(storage)) {
    const value = storage.getItem(key);
    if (value !== null) settings[key] = value;
  }
  return { app: APP, kind: KIND, version: VERSION, exportedAt: now.toISOString(), settings };
}

export const settingsFileName = (now = new Date()) => `courseline-settings-${now.toISOString().slice(0, 10)}.json`;

/**
 * The settings in a file exportSettings wrote, or null if it is not one (not JSON, another kind of file, or from a
 * newer Courseline). Keys that are not settings are dropped, so a file cannot write anything else into storage.
 */
export function parseSettingsFile(text: string): Record<string, string> | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const file = data as Partial<SettingsFile>;
  if (file.app !== APP || file.kind !== KIND || typeof file.version !== 'number' || file.version > VERSION) return null;
  if (!file.settings || typeof file.settings !== 'object' || Array.isArray(file.settings)) return null;
  const settings: Record<string, string> = {};
  for (const [key, value] of Object.entries(file.settings)) {
    if (isSettingKey(key) && typeof value === 'string') settings[key] = value;
  }
  return settings;
}

/**
 * Replaces this browser's settings with these: a setting the file does not have goes back to its default. The
 * contexts read storage when they start, so reload the page afterwards.
 */
export function importSettings(settings: Record<string, string>, storage: Storage = localStorage): void {
  for (const key of settingKeys(storage)) storage.removeItem(key);
  for (const [key, value] of Object.entries(settings)) {
    if (isSettingKey(key)) storage.setItem(key, value);
  }
  // The palette index.html paints with before the app starts, so the imported accent shows from the first frame.
  const accent = storage.getItem(ACCENT_KEY);
  if (!isHex(accent)) storage.removeItem(ACCENT_KEY);
  if (isHex(accent) && accent.toLowerCase() !== DEFAULT_ACCENT) storage.setItem(ACCENT_VARS_KEY, JSON.stringify(accentVars(accent)));
  else storage.removeItem(ACCENT_VARS_KEY);
}
