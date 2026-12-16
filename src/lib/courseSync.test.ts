import { afterEach, describe, expect, it } from 'vitest';
import { canvasNickname, fromCanvas, setSyncWithCanvas, syncWithCanvas } from './courseSync';

afterEach(() => localStorage.clear());

describe('course sync', () => {
  it('is off until switched on, and remembers', () => {
    expect(syncWithCanvas()).toBe(false);
    setSyncWithCanvas(true);
    expect(syncWithCanvas()).toBe(true);
    setSyncWithCanvas(false);
    expect(localStorage.getItem('courseline.sync-course-styles')).toBeNull();
  });

  it('cuts a nickname to what Canvas takes (under 60 characters)', () => {
    expect(canvasNickname('  Physics  ')).toBe('Physics');
    expect(canvasNickname('x'.repeat(80))).toHaveLength(59);
    expect(canvasNickname('   ')).toBe('');
  });

  it("brings in Canvas's nickname, color and order for the courses listed", () => {
    const canvas = { nicknames: { 7: 'Physics', 9: 'Elsewhere' }, colors: { 7: '#AA0000', 8: 'red' }, positions: { 8: 0, 7: 1 } };
    expect(fromCanvas(canvas, [6, 7, 8])).toEqual({ styles: { 7: { nickname: 'Physics', color: '#aa0000' } }, order: [8, 7, 6] });
    expect(fromCanvas({ nicknames: {}, colors: {}, positions: {} }, [6, 7])).toEqual({ styles: {}, order: null });
  });
});
