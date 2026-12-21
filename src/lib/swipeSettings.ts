import { useSyncExternalStore } from 'react';

// How two-finger trackpad swipes behave, as the student set it in Settings → General → Trackpad swipes (a computer's
// setting: a finger on a screen always moves things exactly as far as it goes, with the values in swipeMotion.ts).
// Trackpads differ in how far a swipe goes. Read when a swipe begins, so a change
// counts from the next one. Saved in this browser and exported with the other settings (settingsTransfer's KEYS).

export const SWIPE_KEY = 'courseline.swipes';

export interface SwipeSettings {
  /** How far things move for what the trackpad says: 1 is as Chrome scrolls. */
  speed: number;
  /** How far a row has to be swiped to stay open, in px. */
  openAt: number;
  /** How far past its open buttons a long swipe does the first action, in px. */
  longAt: number;
  /** Whether a long swipe left archives, as a finger's does. */
  longLeft: boolean;
  /** How far a message has to be swiped to answer it, in px. */
  replyAt: number;
  /** How long fingers can rest before the swipe is over, in ms (a flick's end is known sooner: trackpadGlide.ts). */
  pause: number;
  /** How long a let-go row takes to come to rest, about, in ms. */
  settle: number;
  /** How much it swings past its place first: 0 not at all. */
  bounce: number;
}

/** As close to Apple's Messages on a Mac as could be measured (swipeMotion.ts). */
export const SWIPE_DEFAULTS: SwipeSettings = { speed: 1, openAt: 65, longAt: 30, longLeft: true, replyAt: 56, pause: 140, settle: 500, bounce: 0 };

export type SwipeNumber = Exclude<keyof SwipeSettings, 'longLeft'>;

/** What each number can be: also what a saved or imported one is held to. */
export const SWIPE_RANGES: Record<SwipeNumber, { min: number; max: number; step: number }> = {
  speed: { min: 0.4, max: 2.5, step: 0.1 },
  openAt: { min: 20, max: 130, step: 5 },
  longAt: { min: 10, max: 120, step: 5 },
  replyAt: { min: 24, max: 120, step: 4 },
  pause: { min: 40, max: 400, step: 20 },
  settle: { min: 150, max: 800, step: 50 },
  bounce: { min: 0, max: 0.6, step: 0.1 },
};

/** The saved settings; each one that is missing or no number takes its default, and one out of range its limit. */
export function parseSwipeSettings(raw: string | null): SwipeSettings {
  let saved: Record<string, unknown> = {};
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    if (value && typeof value === 'object') saved = value as Record<string, unknown>;
  } catch {
    // a bad saved value is ignored, as everywhere
  }
  const settings = { ...SWIPE_DEFAULTS, longLeft: saved.longLeft !== false };
  for (const key of Object.keys(SWIPE_RANGES) as SwipeNumber[]) {
    const value = saved[key];
    if (typeof value === 'number' && Number.isFinite(value)) settings[key] = Math.min(SWIPE_RANGES[key].max, Math.max(SWIPE_RANGES[key].min, value));
  }
  return settings;
}

/** As changed in this tab when storage refused to save them. */
let unsaved: string | null = null;
let cache: { raw: string | null; value: SwipeSettings } | null = null;

export function swipeSettings(): SwipeSettings {
  let raw = unsaved;
  try {
    raw ??= localStorage.getItem(SWIPE_KEY);
  } catch {
    // storage blocked (a private window): the defaults
  }
  if (!cache || cache.raw !== raw) cache = { raw, value: parseSwipeSettings(raw) };
  return cache.value;
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === SWIPE_KEY && listener(); // another tab changed it
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Changes some of them; null goes back to the defaults. */
export function setSwipeSettings(patch: Partial<SwipeSettings> | null): void {
  const next = patch && { ...swipeSettings(), ...patch };
  try {
    if (next) localStorage.setItem(SWIPE_KEY, JSON.stringify(next));
    else localStorage.removeItem(SWIPE_KEY);
    unsaved = null;
  } catch {
    unsaved = JSON.stringify(next ?? {}); // kept for this visit only
  }
  listeners.forEach((notify) => notify());
}

export const useSwipeSettings = (): SwipeSettings => useSyncExternalStore(subscribe, swipeSettings);

/** A computer with a trackpad or a mouse, which these settings are for: not a phone or tablet. */
export const hasTrackpad = (): boolean => typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
