import { describe, expect, it } from 'vitest';
import { byDayOf, calendarContexts, dateKey, eventDays, eventTime, gridRange, localInputValue, monthGrid } from './calendar';

describe('monthGrid', () => {
  it('fills whole weeks starting on Sunday', () => {
    const days = monthGrid(2026, 9, 0); // October 2026 starts on a Thursday
    expect(days.length % 7).toBe(0);
    expect(days[0].getDay()).toBe(0);
    expect(dateKey(days[0])).toBe('2026-09-27');
    expect(dateKey(days[days.length - 1])).toBe('2026-10-31');
  });

  it('can start weeks on Monday', () => {
    const days = monthGrid(2026, 9, 1);
    expect(days[0].getDay()).toBe(1);
    expect(dateKey(days[0])).toBe('2026-09-28');
  });

  it('uses only as many weeks as the month needs', () => {
    expect(monthGrid(2026, 1, 0)).toHaveLength(28); // Feb 2026 starts on a Sunday and has 28 days
    expect(monthGrid(2026, 7, 0)).toHaveLength(42); // Aug 2026 spans six weeks
  });

  it('rolls over the year', () => {
    expect(dateKey(monthGrid(2026, 11, 0).at(-1)!)).toBe('2027-01-02');
  });
});

describe('dateKey', () => {
  it('uses the local calendar day', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('calendar events (calendar-dashboard)', () => {
  it('gridRange covers the whole grid, end exclusive', () => {
    expect(gridRange(2026, 9, 0)).toEqual({ start: '2026-09-27', end: '2026-11-01' });
  });

  it('eventDays: all-day events on their date, timed ones on each day they span', () => {
    expect(eventDays({ all_day: true, all_day_date: '2026-10-05', start_at: '2026-10-05T00:00:00Z', end_at: '2026-10-05T00:00:00Z' })).toEqual(['2026-10-05']);
    expect(eventDays({ start_at: new Date(2026, 9, 5, 10).toISOString(), end_at: new Date(2026, 9, 5, 11).toISOString() })).toEqual(['2026-10-05']);
    expect(eventDays({ start_at: new Date(2026, 9, 5, 22).toISOString(), end_at: new Date(2026, 9, 7, 9).toISOString() })).toEqual(['2026-10-05', '2026-10-06', '2026-10-07']);
    // Ends at midnight: not on the next day.
    expect(eventDays({ start_at: new Date(2026, 9, 5, 20).toISOString(), end_at: new Date(2026, 9, 6, 0).toISOString() })).toEqual(['2026-10-05']);
    expect(eventDays({ start_at: null, end_at: null })).toEqual([]);
  });

  it('byDayOf puts an item under every day it falls on', () => {
    const map = byDayOf([{ days: ['a', 'b'] }, { days: ['b'] }], (x) => x.days);
    expect(map.get('a')).toHaveLength(1);
    expect(map.get('b')).toHaveLength(2);
  });

  it('calendarContexts lists the courses, then the student', () => {
    expect(calendarContexts([1, 2], 42)).toEqual(['course_1', 'course_2', 'user_42']);
    expect(calendarContexts([1], null)).toEqual(['course_1']);
  });

  it('eventTime says All day for all-day events', () => {
    expect(eventTime({ all_day: true, start_at: '2026-10-05T00:00:00Z', end_at: null })).toBe('All day');
    expect(eventTime({ start_at: new Date(2026, 9, 5, 10).toISOString(), end_at: new Date(2026, 9, 5, 11, 30).toISOString() })).toMatch(/10.*–.*11.*30/);
  });

  it('localInputValue is local time for datetime-local inputs', () => {
    expect(localInputValue(new Date(2026, 0, 5, 9, 7))).toBe('2026-01-05T09:07');
  });
});
