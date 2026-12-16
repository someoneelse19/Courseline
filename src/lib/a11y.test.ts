// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { loadA11y, saveA11y } from './a11y';

afterEach(() => {
  localStorage.clear();
  saveA11y({ contrast: false, dyslexicFont: false });
});

describe('accessibility settings', () => {
  it('start off, and apply to the page as they are saved', () => {
    expect(loadA11y()).toEqual({ contrast: false, dyslexicFont: false });
    saveA11y({ contrast: true, dyslexicFont: false });
    expect(document.documentElement.dataset.contrast).toBe('more');
    expect(document.documentElement.dataset.font).toBeUndefined();
    saveA11y({ contrast: true, dyslexicFont: true });
    expect(document.documentElement.dataset.font).toBe('dyslexic');
    expect(loadA11y()).toEqual({ contrast: true, dyslexicFont: true });
  });

  it('forget themselves when both are off, and ignore a damaged entry', () => {
    saveA11y({ contrast: true, dyslexicFont: false });
    saveA11y({ contrast: false, dyslexicFont: false });
    expect(localStorage.getItem('courseline.a11y')).toBeNull();
    expect(document.documentElement.dataset.contrast).toBeUndefined();
    localStorage.setItem('courseline.a11y', '{oops');
    expect(loadA11y()).toEqual({ contrast: false, dyslexicFont: false });
  });
});
