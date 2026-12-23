// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseSwipeSettings, setSwipeSettings, SWIPE_DEFAULTS, SWIPE_KEY, swipeSettings } from './swipeSettings';

afterEach(() => {
  vi.restoreAllMocks();
  setSwipeSettings(null);
});

describe('trackpad swipe settings', () => {
  it('holds a saved value to its range, and takes the default for what is missing or no number', () => {
    expect(parseSwipeSettings(null)).toEqual(SWIPE_DEFAULTS);
    expect(parseSwipeSettings('not json')).toEqual(SWIPE_DEFAULTS);
    expect(parseSwipeSettings('{"speed":99,"openAt":-5,"pause":"200","bounce":0.2,"longLeft":"yes"}')).toEqual({ ...SWIPE_DEFAULTS, speed: 2.5, openAt: 20, bounce: 0.2 });
  });

  it('saves a change at once, and a reset leaves nothing saved', () => {
    setSwipeSettings({ openAt: 30 });
    setSwipeSettings({ longLeft: true });
    expect(swipeSettings()).toEqual({ ...SWIPE_DEFAULTS, openAt: 30, longLeft: true });
    setSwipeSettings(null);
    expect(swipeSettings()).toEqual(SWIPE_DEFAULTS);
    expect(localStorage.getItem(SWIPE_KEY)).toBeNull();
  });

  it('keeps a change for the visit when storage refuses it', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    setSwipeSettings({ speed: 2 });
    expect(swipeSettings().speed).toBe(2);
  });
});
