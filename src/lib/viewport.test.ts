import { afterEach, describe, expect, it, vi } from 'vitest';
import { SLIDE, visibleArea, watchViewport } from './viewport';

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
  it('does not follow a page pulled past its end: iOS keeps what is fixed where it was', () => {
    expect(visibleArea(812, view(812, 142))).toEqual({ top: null, height: null, keyboard: false }); // a finger going up
    expect(visibleArea(812, view(812, -182))).toEqual({ top: null, height: null, keyboard: false }); // and down
    expect(visibleArea(812, view(416, 396 + 100))).toEqual({ top: 396, height: 416, keyboard: true }); // slid all the way, and pulled
    expect(visibleArea(812, view(416, 100))).toEqual({ top: 100, height: 416, keyboard: true }); // slid part of the way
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
    vi.useRealTimers();
  });

  /** iOS with the keyboard up over a field near the bottom: the visible part 508 px tall, moved down 336 px. */
  function typing() {
    const fake = Object.assign(new EventTarget(), view(844));
    vi.stubGlobal('visualViewport', fake);
    vi.stubGlobal('innerHeight', 844);
    stop = watchViewport();
    const field = document.body.appendChild(document.createElement('textarea'));
    field.focus();
    Object.assign(fake, view(508, 336));
    fake.dispatchEvent(new Event('resize'));
    return { fake, field };
  }

  it('slides the frame while the keyboard opens, for as long as iOS slides the page', () => {
    vi.useFakeTimers();
    const { field } = typing();
    expect(root.getAttribute('data-viewport-moving')).toBe('open');
    expect(root.style.getPropertyValue('--app-top')).toBe('336px');
    vi.advanceTimersByTime(SLIDE.open + 60);
    expect(root.hasAttribute('data-viewport-moving')).toBe(false);
    field.remove();
  });

  it('leaves the frame alone while a finger pulls a page with nothing to scroll, and as it springs back', () => {
    const fake = Object.assign(new EventTarget(), view(812));
    vi.stubGlobal('visualViewport', fake);
    vi.stubGlobal('innerHeight', 812);
    stop = watchViewport();
    // As on a recording (iOS 27.2, Dec 24, 2026): the frame went down by as much, with black above it.
    for (const offsetTop of [25, 53, 80, 99, 114, 142, 97, 43, 12, 2, 0]) {
      fake.offsetTop = offsetTop;
      fake.dispatchEvent(new Event('scroll'));
      expect(root.style.getPropertyValue('--app-top')).toBe('');
      expect(root.style.getPropertyValue('--app-height')).toBe('');
      expect(root.hasAttribute('data-viewport-moving')).toBe(false);
    }
  });

  it('starts closing as the field loses its focus, before iOS says so, and then follows iOS again', () => {
    vi.useFakeTimers();
    const { fake, field } = typing();
    field.blur();
    vi.advanceTimersByTime(1);
    // iOS still reports the keyboard for a moment: the frame is already on its way back.
    fake.dispatchEvent(new Event('resize'));
    expect(root.getAttribute('data-viewport-moving')).toBe('close');
    expect(root.style.getPropertyValue('--app-top')).toBe('');
    expect(root.style.getPropertyValue('--app-height')).toBe('');
    expect(root.hasAttribute('data-keyboard')).toBe(false);
    // Later iOS has left an offset behind: that is followed.
    Object.assign(fake, view(820, 24));
    vi.advanceTimersByTime(800);
    expect(root.style.getPropertyValue('--app-top')).toBe('24px');
    field.remove();
  });

  it('holds the page still under a finger only while the keyboard is up', () => {
    const drag = () => {
      const move = Object.assign(new Event('touchmove', { bubbles: true, cancelable: true }), { touches: [{ clientX: 0, clientY: 40 }] });
      document.body.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true }), { touches: [{ clientX: 0, clientY: 0 }] }));
      document.body.dispatchEvent(move);
      return move.defaultPrevented;
    };
    vi.useFakeTimers();
    const { field } = typing();
    expect(drag()).toBe(true);
    field.blur();
    expect(drag()).toBe(false);
    field.remove();
  });

  it('does not close when the focus goes from one field to another', () => {
    vi.useFakeTimers();
    const { field } = typing();
    const other = document.body.appendChild(document.createElement('input'));
    other.focus();
    vi.advanceTimersByTime(1);
    expect(root.hasAttribute('data-keyboard')).toBe(true);
    expect(root.style.getPropertyValue('--app-top')).toBe('336px');
    field.remove();
    other.remove();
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
