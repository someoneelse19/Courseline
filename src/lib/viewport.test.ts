import { describe, expect, it } from 'vitest';
import { visibleArea } from './viewport';

describe('visibleArea', () => {
  it('leaves the height to the browser with no keyboard', () => {
    expect(visibleArea(844, 844, 1)).toEqual({ height: null, keyboard: false });
  });
  it('ignores the browser bars coming and going', () => {
    expect(visibleArea(844, 760, 1)).toEqual({ height: null, keyboard: false });
  });
  it('is what the keyboard leaves', () => {
    expect(visibleArea(844, 508.4, 1)).toEqual({ height: 508, keyboard: true });
  });
  it('does nothing while the page is pinched in', () => {
    expect(visibleArea(844, 422, 2)).toEqual({ height: null, keyboard: false });
  });
});
