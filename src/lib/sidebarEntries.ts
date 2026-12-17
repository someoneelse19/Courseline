import { useSyncExternalStore } from 'react';

// The sidebar items the student can hide in Settings → Appearance → Sidebar. Dashboard, Messages and Settings always
// show, so they are not here. My files is hidden unless switched on, and Groups shows once the student is in a group
// (a current one, splitGroups) unless switched off; both need a token. The rest show unless switched off. Saved in
// this browser and exported with the other settings (settingsTransfer's KEYS).

export const SIDEBAR_KEY = 'courseline.sidebar';

export interface SidebarChoices {
  /** Show All assignments. On until switched off. */
  assignments: boolean;
  /** Show Calendar. On until switched off. */
  calendar: boolean;
  /** Show Communities. On until switched off. */
  communities: boolean;
  /** Show Groups while the student is in a group. On until switched off. */
  groups: boolean;
  /** Show My files. Off until switched on. */
  myFiles: boolean;
}

export type SidebarEntry = keyof SidebarChoices;

/** The entries that need a token (Canvas's groups and the student's own files). */
export const TOKEN_ONLY_ENTRIES: readonly SidebarEntry[] = ['groups', 'myFiles'];

export const SIDEBAR_DEFAULTS: SidebarChoices = {
  assignments: true,
  calendar: true,
  communities: true,
  groups: true,
  myFiles: false,
};

/** Whether an entry shows: the student's choice, and a token for the entries that need one. */
export function entryShown(entry: SidebarEntry, choices: SidebarChoices, token: boolean): boolean {
  return choices[entry] && (token || !TOKEN_ONLY_ENTRIES.includes(entry));
}

/** The saved choices, each one that is missing or not a yes/no taking its default. */
export function parseSidebarChoices(raw: string | null): SidebarChoices {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    if (value && typeof value === 'object') saved = value as Record<string, unknown>;
  } catch {
    // a bad saved value is ignored, as everywhere
  }
  const pick = (k: SidebarEntry) => (typeof saved[k] === 'boolean' ? (saved[k] as boolean) : SIDEBAR_DEFAULTS[k]);
  return {
    assignments: pick('assignments'),
    calendar: pick('calendar'),
    communities: pick('communities'),
    groups: pick('groups'),
    myFiles: pick('myFiles'),
  };
}

let cache: { raw: string | null; value: SidebarChoices } | null = null;
function stored(): string | null {
  try {
    return localStorage.getItem(SIDEBAR_KEY);
  } catch {
    return null; // storage blocked (a private window): the defaults
  }
}

/** The choices as last saved, or as changed in this tab when storage refused to save them. */
let unsaved: string | null = null;

function snapshot(): SidebarChoices {
  const raw = unsaved ?? stored();
  if (!cache || cache.raw !== raw) cache = { raw, value: parseSidebarChoices(raw) };
  return cache.value;
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === SIDEBAR_KEY && listener(); // another tab changed it
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function setSidebarChoice(entry: SidebarEntry, on: boolean): void {
  const raw = JSON.stringify({ ...snapshot(), [entry]: on });
  try {
    localStorage.setItem(SIDEBAR_KEY, raw);
    unsaved = null;
  } catch {
    unsaved = raw; // kept for this visit only
  }
  listeners.forEach((notify) => notify());
}

export function useSidebarChoices(): SidebarChoices {
  return useSyncExternalStore(subscribe, snapshot);
}
