import { afterEach, describe, expect, it } from 'vitest';
import { loadOptions, OPTIONS_KEY } from './options';

afterEach(() => localStorage.clear());

describe('loadOptions()', () => {
  it('gives the usual month view for one there no longer is, and keeps the rest', () => {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify({ month: 'stacked', day: 'multi', done: false }));
    expect(loadOptions()).toEqual({ month: 'details', day: 'multi', done: false });
  });
});
