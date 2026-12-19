import { useSyncExternalStore } from 'react';

// The first run (components/Welcome/): a choice between a tour and a quick setup, shown once per browser. `open` is
// saved when it first shows, so a reload in the middle brings it back; `done` once it is finished or skipped. Settings →
// General can open the tour or the setup again. State, not a setting: never exported.

export const WELCOME_KEY = 'courseline.welcome';

/** Where the first run is: the choice, the tour, importing a settings file, then the setup's screens in order. */
export type WelcomeStep = 'choose' | 'tour' | 'import' | 'courses' | 'styles' | 'look';

/** Saved by anyone who has used Courseline before the first run existed: they need no welcome. */
const USED_BEFORE = /^courseline\.(visits\..+|selected-courses|course-styles|course-order)$/;

/** Whether this browser still has its first run ahead (and notes the answer). */
export function needsWelcome(storage: Storage = localStorage): boolean {
  try {
    const saved = storage.getItem(WELCOME_KEY);
    if (saved) return saved === 'open';
    const used = Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '').some((key) => USED_BEFORE.test(key));
    storage.setItem(WELCOME_KEY, used ? 'done' : 'open');
    return !used;
  } catch {
    return false; // storage blocked: it would come back on every visit
  }
}

/** undefined until first asked; kept outside React so a language change, which remounts the app, keeps the place. */
let step: WelcomeStep | null | undefined;
const listeners = new Set<() => void>();
const snapshot = () => (step === undefined ? (step = needsWelcome() ? 'choose' : null) : step);
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function go(next: WelcomeStep | null) {
  step = next;
  listeners.forEach((notify) => notify());
}

export const openWelcome = (next: WelcomeStep) => go(next);

export function markWelcomed(): void {
  try {
    localStorage.setItem(WELCOME_KEY, 'done');
  } catch {
    /* storage blocked */
  }
}

/** Finished or skipped: it does not come back on its own. */
export function closeWelcome(): void {
  markWelcomed();
  go(null);
}

export const useWelcome = (): WelcomeStep | null => useSyncExternalStore(subscribe, snapshot);

/** Tests: forget where it was. */
export const resetWelcome = () => {
  step = undefined;
};
