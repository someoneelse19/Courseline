import { useSyncExternalStore } from 'react';

// Two sidebar entries the student switches in Settings → Appearance: My files, hidden unless switched on, and Groups,
// shown once the student is in a group (a current one, splitGroups) unless switched off. Both need a token. Saved in
// this browser and exported with the other settings (settingsTransfer's KEYS).

export const SIDEBAR_KEY = 'courseline.sidebar';

export interface SidebarChoices {
  /** Show My files. Off until switched on. */
  myFiles: boolean;
  /** Show Groups while the student is in a group. On until switched off. */
  groups: boolean;
}

export const SIDEBAR_DEFAULTS: SidebarChoices = { myFiles: false, groups: true };

/** The saved choices, each one that is missing or not a yes/no taking its default. */
export function parseSidebarChoices(raw: string | null): SidebarChoices {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    if (value && typeof value === 'object') saved = value as Record<string, unknown>;
  } catch {
    // a bad saved value is ignored, as everywhere
  }
  const pick = (k: keyof SidebarChoices) => (typeof saved[k] === 'boolean' ? (saved[k] as boolean) : SIDEBAR_DEFAULTS[k]);
  return { myFiles: pick('myFiles'), groups: pick('groups') };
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

export function setSidebarChoice(entry: keyof SidebarChoices, on: boolean): void {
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
