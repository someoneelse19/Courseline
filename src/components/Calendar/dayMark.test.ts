import { expect, it } from 'vitest';
import { dayMark, TODAY_ALONE } from './dayMark';

// Any color can be the accent, black and gray too, so the shape has to tell today and the selected day apart.
const shape = (mark: string) => ({ filled: /(^| )bg-/.test(mark), ring: /(^| )(inset-ring-|shadow-)/.test(mark) });

it('tells today, the selected day, both and neither apart by their shape', () => {
  expect(shape(dayMark(false, false))).toEqual({ filled: false, ring: false });
  expect(shape(dayMark(false, true))).toEqual({ filled: true, ring: false });
  expect(shape(dayMark(true, false))).toEqual({ filled: false, ring: true });
  expect(shape(dayMark(true, true))).toEqual({ filled: true, ring: true });
});

it('marks today in the accent color, never the selected day', () => {
  for (const mark of [dayMark(true, false), dayMark(true, true), TODAY_ALONE]) expect(mark).toContain('accent-600');
  expect(dayMark(false, true)).not.toContain('accent');
});

it('fills today with the light accent in dark mode, where a dark one would not be seen', () => {
  for (const mark of [dayMark(true, true), TODAY_ALONE]) expect(mark).toContain('dark:bg-accent-300 dark:text-black');
});
