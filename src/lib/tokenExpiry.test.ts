import { beforeEach, describe, expect, it } from 'vitest';
import { dayFromToday, daysUntil, expiryWarning, saveTokenExpiry, TOKEN_EXPIRY_KEY } from './tokenExpiry';
import { isSettingKey } from './settingsTransfer';

beforeEach(() => localStorage.clear());
const now = new Date(2026, 11, 15, 22, 30); // Dec 15, late evening, local time

describe('token expiry', () => {
  it('counts whole local days to the expiry day', () => {
    expect(daysUntil('2026-12-15', now)).toBe(0);
    expect(daysUntil('2026-12-16', now)).toBe(1);
    expect(daysUntil('2026-12-14', now)).toBe(-1);
    expect(daysUntil('2027-01-15', now)).toBe(31);
  });

  it('warns from a week before, and once it has passed', () => {
    expect(expiryWarning('2026-12-23', now)).toBeNull(); // 8 days
    expect(expiryWarning('2026-12-22', now)).toBe(7);
    expect(expiryWarning('2026-12-15', now)).toBe(0);
    expect(expiryWarning('2026-12-01', now)).toBe(-14);
    expect(expiryWarning(null, now)).toBeNull();
  });

  it('gives a date-field day from today', () => {
    expect(dayFromToday(0, now)).toBe('2026-12-15');
    expect(dayFromToday(120, now)).toBe('2027-04-14');
  });

  it('saves a real day only, forgets on null, and is never exported as a setting', () => {
    saveTokenExpiry('2027-01-10');
    expect(localStorage.getItem(TOKEN_EXPIRY_KEY)).toBe('2027-01-10');
    saveTokenExpiry('next week');
    expect(localStorage.getItem(TOKEN_EXPIRY_KEY)).toBeNull();
    saveTokenExpiry('2027-01-10');
    saveTokenExpiry(null);
    expect(localStorage.getItem(TOKEN_EXPIRY_KEY)).toBeNull();
    expect(isSettingKey(TOKEN_EXPIRY_KEY)).toBe(false);
  });
});
