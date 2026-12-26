import { afterEach, describe, expect, it, vi } from 'vitest';
import { daysText, summaryDays, summaryRange, sheetGroups, groupIdFromContext, addDays, lastWholeDay, weekOf, byDayOf, calendarContexts, dateKey, eventDays, eventTime, gridRange, isOwnPersonalEvent, localInputValue, monthGrid, moveEnd, moveStart, newEventFields, newItemFields, openSlots, ownBookings, personalEventFields, personalEventInput, repeatRule, inSeries, sheetFull, withBookings, type PersonalEventFields } from './calendar';
import type { AppointmentGroup, CalendarEvent } from '../api/types';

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

describe('sign-up slots', () => {
  const slot = (id: number, start: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
    id,
    title: '',
    start_at: start,
    end_at: start.replace(':00:00', ':30:00'),
    context_code: 'course_1',
    ...extra,
  });
  const group = (extra: Partial<AppointmentGroup> = {}): AppointmentGroup => ({
    id: 9,
    title: 'Office hours',
    location_name: 'Room 4',
    appointments: [
      slot(1, '2026-12-20T10:00:00Z'),
      slot(2, '2026-12-18T10:00:00Z'),
      slot(3, '2026-12-01T10:00:00Z'), // past
      slot(4, '2026-12-21T10:00:00Z', { available_slots: 0 }), // full
      slot(5, '2026-12-22T10:00:00Z', { reserved: true, child_events: [{ id: 50, own_reservation: true }] }),
    ],
    ...extra,
  });
  const now = new Date('2026-12-15T00:00:00Z');

  it('lists future, open, unbooked slots soonest first', () => {
    expect(openSlots([group()], now).map((s) => s.slot.id)).toEqual([2, 1]);
  });

  it('finds own bookings by child event, by reserved time, or by the reserved flag', () => {
    expect(ownBookings([group()]).map((b) => [b.slot.id, b.bookingId])).toEqual([[5, 50]]);
    const byTime = group({ appointments: [slot(1, '2026-12-20T10:00:00Z')], reserved_times: [{ id: 77, start_at: '2026-12-20T10:00:00Z', end_at: '2026-12-20T10:30:00Z' }] });
    expect(ownBookings([byTime]).map((b) => b.bookingId)).toEqual([77]);
    expect(openSlots([byTime], now)).toEqual([]);
  });

  it('knows when the student holds as many bookings as a sheet allows', () => {
    const g = group({ max_appointments_per_participant: 1 });
    expect(sheetFull(g, ownBookings([g]))).toBe(true);
    expect(sheetFull(group({ max_appointments_per_participant: 2 }), ownBookings([g]))).toBe(false);
    expect(sheetFull(group({ max_appointments_per_participant: null }), ownBookings([g]))).toBe(false);
  });

  it('adds bookings to the events once, titled by their sheet, and maps them to what cancels them', () => {
    const bookings = ownBookings([group()]);
    const { events, cancels } = withBookings([slot(100, '2026-12-19T10:00:00Z', { title: 'Lecture' })], bookings);
    expect(events.map((e) => [e.id, e.title, e.location_name])).toEqual([
      [100, 'Lecture', undefined],
      [50, 'Office hours', 'Room 4'],
    ]);
    expect(cancels.get(50)).toBe(50);
    expect(cancels.get(5)).toBe(50);
    // Canvas already lists the booking: not added again.
    expect(withBookings([slot(50, '2026-12-22T10:00:00Z', { title: 'Office hours' })], bookings).events).toHaveLength(1);
  });
});

describe('personal events', () => {
  it('turns the form into a request with local times, or null when it cannot be saved', () => {
    const input = personalEventInput({ title: ' Study ', date: '2026-12-16', start: '09:30', end: '11:00', location: ' Library ' });
    expect(input).toEqual({
      title: 'Study',
      start_at: new Date(2026, 11, 16, 9, 30).toISOString(),
      end_at: new Date(2026, 11, 16, 11, 0).toISOString(),
      all_day: false,
      location_name: 'Library',
    });
    expect(personalEventInput({ title: '', date: '2026-12-16', start: '09:30', end: '11:00', location: '' })).toBeNull();
    expect(personalEventInput({ title: 'X', date: '2026-12-16', start: '11:00', end: '11:00', location: '' })).toBeNull();
  });

  it('makes an all-day event start and end at the day’s local midnight', () => {
    const input = personalEventInput({ title: 'Field trip', date: '2026-12-16', start: '', end: '', location: '', allDay: true });
    const midnight = new Date(2026, 11, 16).toISOString();
    expect(input).toMatchObject({ start_at: midnight, end_at: midnight, all_day: true });
    expect(input).not.toHaveProperty('rrule');
  });

  it('gives a repeating event its RRULE, with a count Canvas accepts', () => {
    const base = { title: 'Study group', date: '2026-12-16', start: '17:00', end: '18:00', location: '' };
    expect(personalEventInput({ ...base, repeat: 'weekly', count: 8 })?.rrule).toBe('FREQ=WEEKLY;INTERVAL=1;COUNT=8');
    expect(personalEventInput({ ...base, repeat: 'biweekly', count: 4 })?.rrule).toBe('FREQ=WEEKLY;INTERVAL=2;COUNT=4');
    expect(personalEventInput({ ...base, repeat: 'monthly', count: 500 })?.rrule).toBe('FREQ=MONTHLY;INTERVAL=1;COUNT=50');
    expect(personalEventInput({ ...base, repeat: 'daily', count: 1 })).not.toHaveProperty('rrule'); // once is not a series
    expect(repeatRule('none', 5)).toBeUndefined();
    expect(inSeries({ series_uuid: 'abc' })).toBe(true);
    expect(inSeries({ series_uuid: null, rrule: null })).toBe(false);
  });

  it('fills the form back from an event', () => {
    const start = new Date(2026, 11, 16, 9, 30).toISOString();
    const end = new Date(2026, 11, 16, 11, 0).toISOString();
    expect(personalEventFields({ title: 'Study', start_at: start, end_at: end, location_name: 'Library' })).toEqual({
      title: 'Study',
      date: '2026-12-16',
      start: '09:30',
      end: '11:00',
      minutes: 90,
      location: 'Library',
      allDay: false,
    });
    expect(personalEventFields({ title: 'Trip', start_at: start, end_at: end, all_day: true, all_day_date: '2026-12-20' })).toMatchObject({ date: '2026-12-20', start: '09:00', end: '10:00' });
  });

  it('only the student’s own non-booking events are theirs to change', () => {
    expect(isOwnPersonalEvent({ context_code: 'user_42' }, 42)).toBe(true);
    expect(isOwnPersonalEvent({ context_code: 'user_42', appointment_group_id: 9 }, 42)).toBe(false);
    expect(isOwnPersonalEvent({ context_code: 'course_1' }, 42)).toBe(false);
  });
});

describe('week days', () => {
  it('finds the week a day is in, from the week’s first weekday', () => {
    expect(weekOf('2026-12-16', 1).map(dateKey)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
    expect(weekOf('2026-12-16', 0).map(dateKey)[0]).toBe('2026-12-13');
    expect(weekOf('2026-12-14', 1).map(dateKey)[0]).toBe('2026-12-14'); // a Monday starts its own week
    expect(weekOf('2026-12-31', 1).map(dateKey)[6]).toBe('2027-01-03');
  });

  it('counts days forward and back across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('lastWholeDay', () => {
  const at = (day: number, hour = 0) => new Date(2026, 9, day, hour).toISOString();
  it('is the day before the midnight an event of whole days ends at', () => {
    expect(lastWholeDay({ start_at: at(8), end_at: at(10) })).toBe('2026-10-09');
    expect(lastWholeDay({ start_at: at(8), end_at: at(9) })).toBe('2026-10-08');
  });
  it('is null for an event with hours, or none', () => {
    expect(lastWholeDay({ start_at: at(8, 9), end_at: at(10) })).toBeNull();
    expect(lastWholeDay({ start_at: at(8), end_at: at(8) })).toBeNull();
    expect(lastWholeDay({ start_at: null, end_at: null })).toBeNull();
  });
  it('gives the days of an event of several, whose time is All day', () => {
    expect(daysText({ start_at: at(8), end_at: at(10) })).toBe('Thu, Oct 8, 2026 – Fri, Oct 9, 2026');
    expect(eventTime({ start_at: at(8), end_at: at(10) })).toBe('All day');
    expect([daysText({ start_at: at(8), end_at: at(9) }), eventTime({ start_at: at(8), end_at: at(9) })]).toEqual([null, 'All day']);
    expect(daysText({ start_at: at(8, 9), end_at: at(10) })).toBeNull();
    expect(eventTime({ start_at: at(8, 9), end_at: at(10) })).not.toBe('All day');
  });
});

describe('group calendars', () => {
  it('asks for each current group’s calendar after the courses and the student’s own', () => {
    expect(calendarContexts([1, 2], 42, [7])).toEqual(['course_1', 'course_2', 'user_42', 'group_7']);
    expect(groupIdFromContext('group_7')).toBe(7);
    expect(groupIdFromContext('course_7')).toBeNull();
  });
});

describe('sheetGroups', () => {
  const sheet = (o: object) => ({ id: 9, title: 'Project check-in', ...o });
  const groups = [{ id: 7, group_category_id: 5 }, { id: 8, group_category_id: 6 }, { id: 9, group_category_id: null }];
  it('gives the student’s groups in the sheet’s group sets, for a sheet booked by groups only', () => {
    expect(sheetGroups(sheet({ participant_type: 'Group', sub_context_codes: ['group_category_5'] }), groups).map((g) => g.id)).toEqual([7]);
    expect(sheetGroups(sheet({ participant_type: 'Group', sub_context_codes: ['group_category_4'] }), groups)).toEqual([]);
    expect(sheetGroups(sheet({ participant_type: 'User', sub_context_codes: ['group_category_5'] }), groups)).toEqual([]);
  });
});

describe('course summary', () => {
  const a = (id: number, name: string, due: string | null) => ({ id, name, due_at: due, course_id: 1 }) as unknown as import('../api/types').Assignment;
  const e = (id: number, title: string, start: string, allDay = false) => ({ id, title, start_at: start, end_at: start, all_day: allDay, all_day_date: allDay ? start.slice(0, 10) : null, context_code: 'course_1' });
  it('lists each date oldest first, events and work by time, all-day first, and undated work last', () => {
    const days = summaryDays(
      [a(1, 'Essay', new Date(2026, 9, 5, 23, 59).toISOString()), a(2, 'Reading log', null), a(3, 'Lab', new Date(2026, 9, 2, 9).toISOString())],
      [e(10, 'Midterm', new Date(2026, 9, 5, 10).toISOString()), e(11, 'Holiday', '2026-10-05', true)],
    );
    expect(days.map((d) => [d.day, d.items.map((i) => i.title)])).toEqual([
      ['2026-10-02', ['Lab']],
      ['2026-10-05', ['Holiday', 'Midterm', 'Essay']],
      ['', ['Reading log']],
    ]);
  });
  it('lists an event of several whole days once, first on its first day', () => {
    const trip = { ...e(12, 'Field trip', new Date(2026, 9, 5).toISOString()), end_at: new Date(2026, 9, 8).toISOString() };
    const days = summaryDays([a(1, 'Essay', new Date(2026, 9, 6, 12).toISOString())], [e(10, 'Midterm', new Date(2026, 9, 5, 10).toISOString()), trip]);
    expect(days.map((d) => [d.day, d.items.map((i) => i.title)])).toEqual([['2026-10-05', ['Field trip', 'Midterm']], ['2026-10-06', ['Essay']]]);
  });

  it('asks for the course’s dates, widened to its work, or a year around now', () => {
    expect(summaryRange({ start_at: '2026-09-01T00:00:00Z', end_at: '2026-12-20T00:00:00Z' }, [a(1, 'x', '2027-01-10T12:00:00Z')])).toEqual({ start: '2026-09-01', end: '2027-01-11' });
    expect(summaryRange(undefined, [], new Date(2026, 11, 16))).toEqual({ start: '2026-06-16', end: '2027-06-17' });
  });
});

describe('a new event', () => {
  afterEach(() => void vi.useRealTimers());
  const times = (f: { start: string; end: string }) => [f.start, f.end];
  /** The fields after these are typed, one after the other. */
  const after = (f: PersonalEventFields, ...typed: ['start' | 'end', string][]) => typed.reduce((now, [field, time]) => ({ ...now, ...(field === 'start' ? moveStart : moveEnd)(now, time) }), f);

  it('lasts an hour from the next full hour, and never past midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 7, 14, 20));
    expect(newEventFields('2026-10-09')).toMatchObject({ date: '2026-10-09', title: '', start: '15:00', end: '16:00' });
    vi.setSystemTime(new Date(2026, 9, 7, 23, 20));
    expect(times(newEventFields('2026-10-09'))).toEqual(['23:00', '23:59']);
  });

  it('starts at the time that was clicked, on a computer and a phone alike', () => {
    expect(times(newItemFields('2026-10-09', '08:30'))).toEqual(['08:30', '09:30']);
  });

  it('keeps its length when the start moves', () => {
    const f = after(newEventFields('2026-10-09', '08:00'), ['end', '09:30']);
    expect(times(after(f, ['start', '10:15']))).toEqual(['10:15', '11:45']);
    expect(times(after(f, ['start', '23:30']))).toEqual(['23:30', '23:59']);
    expect(times(after(f, ['end', '07:00'], ['start', '10:00']))).toEqual(['10:00', '07:00']); // already wrong: left to the student
  });

  it('keeps it through what a time field passes while it is typed in', () => {
    const noon = newEventFields('2026-10-09', '12:00');
    expect(times(after(noon, ['start', ''], ['start', '08:00']))).toEqual(['08:00', '09:00']);
    expect(times(after(noon, ['start', '23:00'], ['start', '11:00']))).toEqual(['11:00', '12:00']); // 11 PM, then AM
    expect(times(after(noon, ['start', '23:59'], ['start', '08:00']))).toEqual(['08:00', '09:00']);
    expect(times(after(newEventFields('2026-10-09', '23:00'), ['start', '10:00']))).toEqual(['10:00', '11:00']);
    expect(times(after(noon, ['end', ''], ['end', '14:00'], ['start', '13:00']))).toEqual(['13:00', '15:00']);
    // An end set while there is no start stays.
    expect(times(after(noon, ['start', ''], ['end', '18:00'], ['start', '17:00']))).toEqual(['17:00', '18:00']);
  });

  it('keeps the length of an event that is being changed', () => {
    const day = (h: number, m = 0) => new Date(2026, 9, 9, h, m).toISOString();
    const f = personalEventFields({ title: 'Lab', start_at: day(9), end_at: day(10, 30) });
    expect(times(after(f, ['start', ''], ['start', '14:00']))).toEqual(['14:00', '15:30']);
  });
});
