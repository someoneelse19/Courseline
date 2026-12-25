import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../i18n';
import { formatClock, formatDue } from './format';
import { timeOf } from './messages';
import { CLOCK_KEY, clockIsGuessed, hourCycleFromWidth, loadClockChoice, parseClock, resetClock, saveClockChoice, weekStartDay, withClock, zoneUses24h } from './systemClock';
import { localeTag } from './systemClockServer';

function setMeta(content: string) {
  document.querySelector('meta[name="courseline-clock"]')?.remove();
  const meta = document.createElement('meta');
  meta.name = 'courseline-clock';
  meta.content = content;
  document.head.append(meta);
  resetClock();
}

afterEach(() => {
  document.querySelector('meta[name="courseline-clock"]')?.remove();
  localStorage.removeItem(CLOCK_KEY);
  resetClock();
  setLanguage('en');
});

const at1506 = new Date(2026, 9, 29, 15, 6).toISOString();

describe('system clock', () => {
  it('uses the 24-hour clock when the computer does, even in English', () => {
    setMeta('{"locale":"en-US","hourCycle":"h23","firstDay":1}');
    expect(timeOf(at1506)).toBe('15:06');
    expect(formatDue(at1506)).toContain('15:06');
    expect(weekStartDay(0)).toBe(1);
  });

  it('uses the 12-hour clock when the computer does, even in Spanish', () => {
    setLanguage('es');
    setMeta('{"locale":"es-ES","hourCycle":"h12"}');
    expect(timeOf(at1506)).toMatch(/^3:06\s?p/);
  });

  it("falls back to the region's own clock and first weekday", () => {
    setMeta('{"locale":"es-ES"}');
    expect(timeOf(at1506)).toBe('15:06');
    expect(weekStartDay(0)).toBe(1);
    setMeta('{"locale":"en-US"}');
    expect(timeOf(at1506)).toBe('3:06 PM');
    expect(weekStartDay(1)).toBe(0);
  });

  it('lets the choice in Settings win, at once, and go back', () => {
    setMeta('{"locale":"en-US","hourCycle":"h12","firstDay":0}');
    expect(formatDue(at1506)).toContain('3:06');
    saveClockChoice({ hourCycle: 'h23', firstDay: 1 });
    expect(timeOf(at1506)).toBe('15:06');
    expect(formatDue(at1506)).toContain('15:06'); // its formatter is cached
    expect(weekStartDay(0)).toBe(1);
    saveClockChoice({ firstDay: 1 }); // only the week
    expect(timeOf(at1506)).toBe('3:06 PM');
    saveClockChoice({});
    expect(localStorage.getItem(CLOCK_KEY)).toBeNull();
    expect(weekStartDay(1)).toBe(0);
  });

  it('ignores a bad saved choice', () => {
    localStorage.setItem(CLOCK_KEY, '{"hourCycle":"h99","firstDay":12,"locale":"es-ES"}');
    expect(loadClockChoice()).toEqual({});
  });

  it("tells the clock from a time field's width", () => {
    // Chrome on a Mac, 20px monospace (12.04px a character): 24-hour, and 12-hour with AM/PM in Hindi and Korean.
    expect(hourCycleFromWidth(65 / 12.04)).toBe('h23');
    expect(hourCycleFromWidth(93 / 12.04)).toBe('h12');
    expect(hourCycleFromWidth(113 / 12.04)).toBe('h12');
    expect(hourCycleFromWidth(NaN)).toBeUndefined(); // no layout
    expect(hourCycleFromWidth(0)).toBeUndefined();
    expect(hourCycleFromWidth(40)).toBeUndefined();
  });

  it('guesses 24-hour time in Europe for a browser that does not tell (Safari), and says it is a guess', () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions');
    const real = new Intl.DateTimeFormat('en-US', { hour: 'numeric' }).resolvedOptions();
    zone.mockReturnValue({ ...real, timeZone: 'Europe/Madrid' });
    resetClock(); // no tag; jsdom's browser is en-US and draws nothing to measure
    expect(timeOf(at1506)).toBe('15:06');
    expect(clockIsGuessed()).toBe(true);
    zone.mockReturnValue({ ...real, timeZone: 'America/New_York' });
    resetClock();
    expect(withClock({ hour: 'numeric' }).hourCycle).toBe('h12');
    saveClockChoice({ hourCycle: 'h12' });
    expect(clockIsGuessed()).toBe(false);
    zone.mockRestore();
    setMeta('{"locale":"en-US"}'); // the dev server told: no guess, wherever it is
    expect(timeOf(at1506)).toBe('3:06 PM');
    expect(clockIsGuessed()).toBe(false);
  });

  it('knows which time zones the guess is for', () => {
    for (const zone of ['Europe/Madrid', 'Europe/Lisbon', 'Atlantic/Canary']) expect(zoneUses24h(zone), zone).toBe(true);
    for (const zone of ['Europe/Athens', 'America/New_York', 'Asia/Kolkata', 'UTC', undefined]) expect(zoneUses24h(zone), zone).toBe(false);
  });

  it('leaves options without an hour alone and drops malformed settings', () => {
    setMeta('{"hourCycle":"h23"}');
    expect(withClock({ month: 'short' })).toEqual({ month: 'short' });
    expect(parseClock('not json')).toEqual({});
    expect(parseClock('{"locale":"<x>","hourCycle":"h24","firstDay":9}')).toEqual({});
  });

  it('turns macOS locales into region tags', () => {
    expect(localeTag('en_US')).toBe('en-US');
    expect(localeTag('es_ES')).toBe('es-ES');
    expect(localeTag('en_GB@rg=eszzzz')).toBe('en-ES');
    expect(localeTag('zh_Hans_CN')).toBe('zh-CN');
    expect(localeTag('fr')).toBe('fr');
  });
});

describe('formatClock', () => {
  it.each(['en', 'es', 'pt'] as const)('has no AM or PM on either clock (%s)', (language) => {
    setLanguage(language);
    const times = () => [new Date(2026, 9, 5, 11, 0), new Date(2026, 9, 5, 15, 5)].map(formatClock);
    saveClockChoice({ hourCycle: 'h12' });
    resetClock();
    expect(times()).toEqual(['11:00', '3:05']);
    saveClockChoice({ hourCycle: 'h23' });
    resetClock();
    expect(times()).toEqual(['11:00', '15:05']);
    setLanguage('en');
  });
});
