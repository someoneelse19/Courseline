import { describe, expect, it } from 'vitest';
import { placeNote } from './Tour';

describe('placeNote', () => {
  it('puts the note beside the entry where there is room', () => {
    expect(placeNote({ left: 12, top: 70, right: 228, bottom: 106 }, 180, 1280, 800).note).toEqual({ left: 244, top: 66 });
  });

  it('keeps it inside the window beside an entry at the bottom', () => {
    expect(placeNote({ left: 12, top: 750, right: 228, bottom: 786 }, 180, 1280, 800).note.top).toBe(800 - 180 - 12);
  });

  it('goes under the entry on a phone, or over it at the bottom', () => {
    expect(placeNote({ left: 12, top: 70, right: 228, bottom: 106 }, 180, 390, 844).note).toEqual({ left: 12, top: 122 });
    expect(placeNote({ left: 12, top: 790, right: 228, bottom: 826 }, 180, 390, 844).note.top).toBe(786 - 12 - 180);
  });

  it('cuts the lit area to the window', () => {
    const { light } = placeNote({ left: 12, top: 300, right: 228, bottom: 2000 }, 180, 1280, 800);
    expect(light.top + light.height).toBe(796);
  });
});
