import { beforeEach, describe, expect, it } from 'vitest';
import type { Assignment, CalendarEvent, PlannerNote } from '../api/types';
import type { DayItems } from '../hooks/useCalendarRange';
import { byDayOf, eventDays } from './calendar';
import { hiddenCalendars, onHiddenCalendars, setHiddenCalendars } from './calendarFilter';
import { calItems, dayBlocks, weekLines } from './calendarLayout';

const at = (day: number, hour = 0, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();
const key = (day: number) => `2026-10-${String(day).padStart(2, '0')}`;
const week = [5, 6, 7, 8, 9, 10, 11].map(key);
let id = 1;
const event = (title: string, start: string, end: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: id++, title, start_at: start, end_at: end, context_code: 'course_1', ...more });
const data = (events: CalendarEvent[], work: [number, string][] = [], notes: [number, string][] = []): DayItems => ({
  events: byDayOf(events, eventDays),
  assignments: byDayOf(work.map(([d, name]) => ({ id: id++, course_id: 2, name, due_at: at(d, 23, 59) }) as Assignment), (a) => [key(new Date(a.due_at!).getDate())]),
  notes: byDayOf(notes.map(([d, title]) => ({ id: id++, title, todo_date: at(d, 12) }) as PlannerNote), (n) => [key(new Date(n.todo_date).getDate())]),
  courseName: () => undefined,
  colorOf: () => '#111',
  eventColor: () => '#222',
});

describe('calItems', () => {
  it('lists an event of several days once, as a bar; a late evening past midnight is not one', () => {
    const items = calItems(data([event('Trip', at(7), at(10)), event('Night lab', at(8, 22), at(9, 1)), event('Holiday', at(6), at(6), { all_day: true, all_day_date: key(6) })]));
    const of = (title: string) => items.find((i) => i.title === title)!;
    expect(of('Trip')).toMatchObject({ bar: true, days: [key(7), key(8), key(9)] });
    expect(of('Night lab')).toMatchObject({ bar: false, days: [key(8), key(9)] });
    expect(of('Holiday')).toMatchObject({ bar: true, days: [key(6)] });
  });

  it('leaves out hidden calendars: a course with its work, a section’s event with its course, and notes', () => {
    const d = data([event('Lecture', at(6, 9), at(6, 10)), event('Section', at(6, 11), at(6, 12), { context_code: 'course_section_9', effective_context_code: 'course_1' })], [[7, 'Essay']], [[8, 'Buy coat']]);
    const names = (...hidden: string[]) => calItems(d, new Set(hidden)).map((i) => i.title);
    expect(names()).toEqual(['Lecture', 'Section', 'Essay', 'Buy coat']);
    expect(names('course_1')).toEqual(['Essay', 'Buy coat']);
    expect(names('course_2', 'notes')).toEqual(['Lecture', 'Section']);
  });
});

describe('weekLines', () => {
  const lines = (items: ReturnType<typeof calItems>, n: number) => {
    const { placed, more } = weekLines(items, week, n);
    return { more, placed: placed.map((p) => `${p.item.title}:${p.line}:${p.from}-${p.to}`).sort() };
  };

  it('keeps a bar on one line across its days, with the rest around it', () => {
    const items = calItems(data([event('Trip', at(6), at(9)), event('Lecture', at(7, 9), at(7, 10)), event('Gym', at(5, 18), at(5, 19))]));
    expect(lines(items, 4)).toEqual({ more: [0, 0, 0, 0, 0, 0, 0], placed: ['Gym:0:0-0', 'Lecture:1:2-2', 'Trip:0:1-3'] });
  });

  it('says how many do not fit, giving up the last line for it', () => {
    const items = calItems(data([event('A', at(6, 8), at(6, 9)), event('B', at(6, 9), at(6, 10)), event('C', at(6, 10), at(6, 11))], [[6, 'Due']]));
    expect(lines(items, 4).more[1]).toBe(0);
    expect(lines(items, 3)).toEqual({ more: [0, 2, 0, 0, 0, 0, 0], placed: ['A:0:1-1', 'B:1:1-1'] });
  });

  it('cuts a bar on every day when one of them has no room for it', () => {
    const items = calItems(data([event('Long', at(5), at(9)), event('Short', at(6), at(8)), event('X', at(6, 9), at(6, 10))]));
    // "Short" is on line 1, which Tuesday needs for "2 more".
    expect(lines(items, 2)).toEqual({ more: [0, 2, 1, 0, 0, 0, 0], placed: ['Long:0:0-3'] });
  });

  it('knows where a bar goes on into another week', () => {
    const [p] = weekLines(calItems(data([event('Trip', at(3), at(7))])), week, 3).placed;
    expect(p).toMatchObject({ from: 0, to: 1, starts: false, ends: true });
  });
});

describe('a long name in a month', () => {
  const day = (items: ReturnType<typeof calItems>, n: number) => {
    const { placed, more } = weekLines(items, week, n, (i) => i.title.startsWith('Long'));
    return { more: more[1], placed: placed.map((p) => `${p.item.title}:${p.line}${p.tall ? '+' : ''}`).sort() };
  };
  const three = () => [event('Long A', at(6, 8), at(6, 9)), event('B', at(6, 9), at(6, 10)), event('Long C', at(6, 10), at(6, 11))];

  it('takes two lines only with lines to spare, from the top down', () => {
    expect(day(calItems(data(three())), 5)).toEqual({ more: 0, placed: ['B:2', 'Long A:0+', 'Long C:3+'] });
    expect(day(calItems(data(three())), 4)).toEqual({ more: 0, placed: ['B:2', 'Long A:0+', 'Long C:3'] });
    expect(day(calItems(data(three())), 3)).toEqual({ more: 0, placed: ['B:1', 'Long A:0', 'Long C:2'] });
    expect(day(calItems(data(three())), 2)).toEqual({ more: 2, placed: ['Long A:0'] });
  });

  it('leaves a bar where it is', () => {
    expect(day(calItems(data([event('Trip', at(6), at(9)), ...three()])), 9).placed).toEqual(['B:3', 'Long A:1+', 'Long C:4+', 'Trip:0']);
    // A gap of one line above a bar is not enough for two.
    const under = [event('First', at(5), at(7)), event('Second', at(5), at(8)), event('Long A', at(7, 8), at(7, 9))];
    const { placed } = weekLines(calItems(data(under)), week, 9, (i) => i.title.startsWith('Long'));
    const bars = placed.filter((p) => p.item.bar && p.from <= 2 && p.to >= 2).map((p) => p.line);
    const name = placed.find((p) => p.item.title === 'Long A')!;
    expect(bars).not.toContain(name.line);
    if (name.tall) expect(bars).not.toContain(name.line + 1);
  });
});

describe('dayBlocks', () => {
  const blocks = (events: CalendarEvent[], day: number) => dayBlocks(calItems(data(events)), key(day)).map((b) => [b.item.title, b.top, b.bottom, `${b.column}/${b.columns}`]);

  it('puts events at the same time side by side, and one after them on its own', () => {
    expect(blocks([event('A', at(6, 10), at(6, 12)), event('B', at(6, 11), at(6, 13)), event('C', at(6, 12), at(6, 13)), event('D', at(6, 13), at(6, 14))], 6)).toEqual([
      ['A', 600, 720, '0/2'],
      ['B', 660, 780, '1/2'],
      ['C', 720, 780, '0/2'],
      ['D', 780, 840, '0/1'],
    ]);
  });

  it('cuts one that runs past midnight at each day’s edge, and gives a short one room for its name', () => {
    const night = event('Night', at(6, 22), at(7, 1));
    expect(blocks([night], 6)).toEqual([['Night', 1320, 1440, '0/1']]);
    expect(blocks([night], 7)).toEqual([['Night', 0, 60, '0/1']]);
    expect(blocks([event('Call', at(6, 9), at(6, 9))], 6)).toEqual([['Call', 540, 565, '0/1']]);
  });
});

describe('hidden calendars', () => {
  beforeEach(() => localStorage.clear());
  it('are kept, and those listening hear of a change', () => {
    let heard = 0;
    const off = onHiddenCalendars(() => heard++);
    expect(hiddenCalendars().size).toBe(0);
    setHiddenCalendars(['notes', 'course_1', 'notes']);
    expect([...hiddenCalendars()]).toEqual(['course_1', 'notes']);
    expect(hiddenCalendars()).toBe(hiddenCalendars()); // the same set, so React does not draw again for nothing
    expect(heard).toBe(1);
    off();
    localStorage.setItem('courseline.calendar.hidden', '{broken');
    expect(hiddenCalendars().size).toBe(0);
  });
});
