import { describe, expect, it } from 'vitest';
import type { CalendarView } from './calendar';
import { clickedDay, namingDay, newEventDay, openingDay, placeDay } from './calendarPlace';

// October 2026: the 7th is a Wednesday, and the weeks start on Monday (1) unless said.
const today = '2026-10-07';
const at = (date: string, clicked: string | null = null, weekStart = 1) => ({ date, clicked, today, weekStart });

it('takes the day in the address, or today', () => {
  expect(placeDay('2026-10-14', today)).toBe('2026-10-14');
  for (const wrong of [null, '', 'soon', '2026-13-40']) expect(placeDay(wrong, today)).toBe(today);
});

it('names a week by the month most of its days are in', () => {
  expect(namingDay('week', '2026-11-01', 1)).toBe('2026-10-29');
  expect(namingDay('week', '2026-09-28', 1)).toBe('2026-10-01');
  expect(namingDay('week', '2026-11-01', 0)).toBe('2026-11-04'); // Sunday first: a week of November
  for (const view of ['day', 'month', 'year'] as const) expect(namingDay(view, '2026-11-01', 1)).toBe('2026-11-01');
});

describe('the clicked day', () => {
  const kept = (clicked: unknown, view: CalendarView, date: string) => clickedDay({ clicked }, view, date, 1);
  it('is what the history entry keeps, while it is on screen', () => {
    expect(kept('2026-10-14', 'week', '2026-10-12')).toBe('2026-10-14');
    expect(kept('2026-10-14', 'week', '2026-10-19')).toBeNull();
    expect(kept('2026-11-01', 'month', '2026-10-07')).toBe('2026-11-01'); // dimmed, in October's last week
    expect(kept('2026-11-02', 'month', '2026-10-07')).toBeNull();
    expect(kept('2026-10-07', 'day', '2026-10-08')).toBeNull(); // today's entry, opened again the day after
    expect(kept('2026-03-01', 'year', '2026-10-07')).toBe('2026-03-01');
  });
  it('is none for an address opened by itself, or a state of something else', () => {
    for (const state of [null, undefined, {}, { file: {} }, { clicked: 7 }, { clicked: 'x' }]) expect(clickedDay(state, 'month', today, 1)).toBeNull();
  });
});

describe('the day another view opens on', () => {
  it('is the clicked day', () => {
    for (const to of ['day', 'month', 'year'] as const) expect(openingDay('week', to, at('2026-10-12', '2026-10-14'))).toBe('2026-10-14');
    expect(openingDay('month', 'week', at(today, '2026-11-01'))).toBe('2026-11-01');
  });
  it('is today from a week with today in it', () => {
    for (const to of ['day', 'month', 'year'] as const) expect(openingDay('week', to, at('2026-10-05'))).toBe(today);
  });
  it('is the first day of another week for Day, and the one that names it for Month and Year', () => {
    expect(openingDay('week', 'day', at('2026-11-01'))).toBe('2026-10-26');
    for (const to of ['month', 'year'] as const) expect(openingDay('week', to, at('2026-11-01'))).toBe('2026-10-29');
  });
  it('is the same day from the other views, and in the same view', () => {
    for (const from of ['day', 'month', 'year'] as const) expect(openingDay(from, 'week', at('2026-11-01'))).toBe('2026-11-01');
    expect(openingDay('month', 'month', at(today, '2026-11-01'))).toBe(today);
  });
});

describe('the day a new event starts on', () => {
  it('is the clicked day', () => expect(newEventDay('week', at('2026-10-05', '2026-10-09'))).toBe('2026-10-09'));
  it('is today when it is on screen', () => {
    for (const view of ['day', 'week', 'month', 'year'] as const) expect(newEventDay(view, at(view === 'day' ? today : '2026-10-05'))).toBe(today);
  });
  it('is the first day on screen otherwise', () => {
    expect(newEventDay('day', at('2026-10-14'))).toBe('2026-10-14');
    expect(newEventDay('week', at('2026-10-14'))).toBe('2026-10-12');
    expect(newEventDay('month', at('2026-11-20'))).toBe('2026-11-01');
    expect(newEventDay('year', at('2027-03-20'))).toBe('2027-01-01');
  });
  it('is a day of the month itself when today is only in its dimmed days', () => {
    expect(newEventDay('month', { ...at('2026-11-20'), today: '2026-10-28' })).toBe('2026-11-01');
  });
});
