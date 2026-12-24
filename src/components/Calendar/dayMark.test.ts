import { expect, it } from 'vitest';
import { dayMark, DAYS_BAND, TODAY_ALONE } from './dayMark';

// Any color can be the accent, black and gray too, so the shape has to tell today and the clicked day apart.
const shape = (mark: string) => ({ filled: /(^| )bg-/.test(mark), ring: /(^| )(inset-ring-|shadow-)/.test(mark) });
const [today, other] = ['2026-10-07', '2026-10-14'];
const plain = dayMark(other, today, today);
const clicked = dayMark(other, today, other);
const todayBeside = dayMark(today, today, other);
const todayClicked = dayMark(today, today, today);

it('tells today, the clicked day, both and neither apart by their shape', () => {
  expect(shape(plain)).toEqual({ filled: false, ring: false });
  expect(shape(clicked)).toEqual({ filled: true, ring: false });
  expect(shape(todayBeside)).toEqual({ filled: false, ring: true });
  expect(shape(todayClicked)).toEqual({ filled: true, ring: true });
});

it('fills today when no day is clicked, and marks nothing else', () => {
  expect(dayMark(today, today, null)).toBe(TODAY_ALONE);
  expect(shape(TODAY_ALONE)).toEqual({ filled: true, ring: false });
  expect(dayMark(other, today, null)).toBe('');
});

it('marks today in the accent color, never the clicked day or the days on screen', () => {
  for (const mark of [todayBeside, todayClicked, TODAY_ALONE]) expect(mark).toContain('accent-600');
  for (const mark of [clicked, DAYS_BAND]) expect(mark).not.toContain('accent');
});

it('fills today with the light accent in dark mode, where a dark one would not be seen', () => {
  for (const mark of [todayClicked, TODAY_ALONE]) expect(mark).toContain('dark:bg-accent-300 dark:text-black');
});
