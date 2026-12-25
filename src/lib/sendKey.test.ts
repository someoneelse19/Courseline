import { describe, expect, it } from 'vitest';
import { isSendKey } from './sendKey';

const press = (key: string, init: KeyboardEventInit = {}, type = 'keydown') => {
  const e = new KeyboardEvent(type, { key, bubbles: true, ...init });
  document.body.dispatchEvent(e);
  return isSendKey(e);
};
const shift = { shiftKey: true };

describe('isSendKey', () => {
  it('is Enter with a Shift key that was pressed and is still down', () => {
    press('Shift', shift);
    expect(press('Enter', shift)).toBe(true);
    press('Shift', {}, 'keyup');
    expect(press('Enter', shift)).toBe(false);
    expect(press('Enter')).toBe(false);
  });

  it('is not the Return key of an iPhone about to write a capital: shiftKey, but no Shift was pressed', () => {
    expect(press('Enter', shift)).toBe(false);
  });

  it('does not take a Shift for held once the window was left, or another key came without it', () => {
    press('Shift', shift);
    window.dispatchEvent(new Event('blur'));
    expect(press('Enter', shift)).toBe(false);
    press('Shift', shift);
    press('a');
    expect(press('Enter', shift)).toBe(false);
  });

  it('is not the Enter that ends a word in an input method, nor one with another key', () => {
    press('Shift', shift);
    expect(press('Enter', { ...shift, isComposing: true })).toBe(false);
    expect(press('Enter', { ...shift, keyCode: 229 })).toBe(false);
    expect(press('Enter', { ...shift, metaKey: true })).toBe(false);
    expect(press('Enter', shift)).toBe(true);
    press('Shift', {}, 'keyup');
  });
});
