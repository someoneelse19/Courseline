import { useSyncExternalStore } from 'react';

// When the student's access token stops working, as they typed it at sign-in (Canvas shows it next to the token;
// student tokens last at most 120 days), so Courseline can warn a week before. Kept with the sign-in, in this browser,
// and forgotten with it on logout. Not a setting: never exported.

export const TOKEN_EXPIRY_KEY = 'courseline.token-expiry';
/** Canvas's longest life for a student token. */
export const TOKEN_MAX_DAYS = 120;
/** The warning shows from this many days before. */
export const WARN_DAYS = 7;

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function read(): string | null {
  try {
    const v = localStorage.getItem(TOKEN_EXPIRY_KEY);
    return isDay(v) ? v : null;
  } catch {
    return null;
  }
}

/** The day the token expires (YYYY-MM-DD), or null to forget it. */
export function saveTokenExpiry(day: string | null): void {
  try {
    if (day && isDay(day)) localStorage.setItem(TOKEN_EXPIRY_KEY, day);
    else localStorage.removeItem(TOKEN_EXPIRY_KEY);
  } catch {
    // storage blocked: no reminder
  }
  notify();
}

export function useTokenExpiry(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
  );
}

/** Whole days from today (local) to `day`: 0 on the day itself, negative once it has passed. */
export function daysUntil(day: string, now = new Date()): number {
  const [y, m, d] = day.split('-').map(Number);
  const end = new Date(y, m - 1, d).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((end - today) / 86_400_000);
}

/** Days left when it is time to warn (WARN_DAYS or fewer, or already expired), else null. */
export function expiryWarning(day: string | null, now = new Date()): number | null {
  if (!day) return null;
  const left = daysUntil(day, now);
  return left <= WARN_DAYS ? left : null;
}

/** A day `days` from today, as a date field wants it (YYYY-MM-DD, local). */
export function dayFromToday(days: number, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
