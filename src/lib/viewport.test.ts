import { afterEach, describe, expect, it, vi } from 'vitest';
import { visibleArea, watchViewport } from './viewport';

const view = (height: number, offsetTop = 0, scale = 1) => ({ height, offsetTop, scale });

describe('visibleArea()', () => {
  it('leaves the frame to the browser without a keyboard', () => {
    expect(visibleArea(844, view(844))).toEqual({ top: null, height: null, keyboard: false });
    expect(visibleArea(844, view(760))).toEqual({ top: null, height: null, keyboard: false }); // Safari's own bars
  });
  it('puts it where the visible part of the page is while the keyboard is up', () => {
    expect(visibleArea(844, view(508.4, 336))).toEqual({ top: 336, height: 508, keyboard: true });
    expect(visibleArea(844, view(508, 0))).toEqual({ top: null, height: 508, keyboard: true });
  });
  it('follows an offset iOS leaves behind once the keyboard has closed', () => {
    expect(visibleArea(844, view(820, 24))).toEqual({ top: 24, height: 820, keyboard: false });
  });
  it('touches nothing while zoomed in, or with a height that cannot be', () => {
    expect(visibleArea(844, view(300, 100, 2))).toEqual({ top: null, height: null, keyboard: false });
    expect(visibleArea(844, view(-59))).toEqual({ top: null, height: null, keyboard: false });
  });
});

describe('watchViewport()', () => {
  const root = document.documentElement;
  let stop = () => {};
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    root.removeAttribute('style');
    root.removeAttribute('data-keyboard');
  });

  it('follows iOS: the visible part moves down although the page has not scrolled, and goes back', () => {
    const fake = Object.assign(new EventTarget(), view(844));
    vi.stubGlobal('visualViewport', fake);
    vi.stubGlobal('innerHeight', 844);
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    stop = watchViewport();
    expect(root.style.getPropertyValue('--app-top')).toBe('');

    Object.assign(fake, { height: 508 });
    fake.dispatchEvent(new Event('resize'));
    Object.assign(fake, { offsetTop: 336 });
    fake.dispatchEvent(new Event('scroll'));
    expect(root.style.getPropertyValue('--app-top')).toBe('336px');
    expect(root.style.getPropertyValue('--app-height')).toBe('508px');
    expect(root.hasAttribute('data-keyboard')).toBe(true);

    Object.assign(fake, view(844));
    fake.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--app-top')).toBe('');
    expect(root.style.getPropertyValue('--app-height')).toBe('');
    expect(root.hasAttribute('data-keyboard')).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('sees the keyboard when the whole page shrinks with it, from how tall it was before the tap', () => {
    const fake = Object.assign(new EventTarget(), view(844));
    vi.stubGlobal('visualViewport', fake);
    vi.stubGlobal('innerHeight', 844);
    stop = watchViewport();
    const field = document.body.appendChild(document.createElement('textarea'));
    field.focus();
    vi.stubGlobal('innerHeight', 508);
    Object.assign(fake, view(508));
    fake.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--app-height')).toBe('508px');
    expect(root.hasAttribute('data-keyboard')).toBe(true);
    field.remove();
    fake.dispatchEvent(new Event('resize')); // a shorter window with nobody typing is only that
    expect(root.hasAttribute('data-keyboard')).toBe(false);
  });

  it('sees the keyboard when innerHeight shrinks with it', () => {
    vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), view(508)));
    vi.stubGlobal('innerHeight', 508);
    vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(844);
    stop = watchViewport();
    expect(root.style.getPropertyValue('--app-height')).toBe('508px');
    vi.restoreAllMocks();
  });
});
