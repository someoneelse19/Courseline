import { describe, expect, it } from 'vitest';
import type { CalItem } from '../../lib/calendarLayout';
import { addMonths, dayIn, itemsByDay, matchesSearch, monthRange, monthsBetween, monthWeeks } from './model';

const item = (o: Partial<CalItem>): CalItem =>
  ({ key: 'e1', kind: 'event', title: 'Seminario de Economía', color: '#000', calendar: 'course_1', days: ['2026-10-05'], bar: false, start: 1, end: 2, event: { id: 1, title: '', start_at: null, end_at: null, context_code: 'course_1', location_name: 'Aula 12' }, ...o }) as CalItem;

describe('months', () => {
  it('count across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthsBetween('2025-11', '2027-02')).toBe(15);
    expect(monthRange('2026-12')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });

  it('leave the days of the months around them blank', () => {
    const weeks = monthWeeks('2026-10', 1); // starts on a Thursday
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual(['', '', '', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']);
    expect(weeks[4]).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '']);
  });

  it('open on today when it is in them, else on the first', () => {
    expect(dayIn('2026-10', '2026-10-05')).toBe('2026-10-05');
    expect(dayIn('2026-11', '2026-10-05')).toBe('2026-11-01');
  });
});

describe('items', () => {
  it('show on each of their days, all-day ones first', () => {
    const days = itemsByDay([item({ key: 'e2', start: 5 }), item({ key: 'e3', bar: true, days: ['2026-10-05', '2026-10-06'] })]);
    expect(days.get('2026-10-05')!.map((i) => i.key)).toEqual(['e3', 'e2']);
    expect(days.get('2026-10-06')!.map((i) => i.key)).toEqual(['e3']);
  });

  it('are found by title, course or place, without accents and in any order', () => {
    expect(matchesSearch(item({}), 'Microeconomía', 'economia seminario')).toBe(true);
    expect(matchesSearch(item({}), 'Microeconomía', 'micro aula')).toBe(true);
    expect(matchesSearch(item({}), undefined, 'biology')).toBe(false);
  });
});
