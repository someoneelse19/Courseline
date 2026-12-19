import { describe, expect, it } from 'vitest';
import { framedByAnotherSite, showFramedNotice } from './framed';

const location = { origin: 'https://courseline.app' };
const win = (top: unknown) => {
  const self = { location } as Record<string, unknown>;
  self.self = self;
  self.top = top === 'self' ? self : top;
  return self as unknown as Window;
};

describe('framedByAnotherSite', () => {
  it('is false in a tab of its own and in a frame of its own origin', () => {
    expect(framedByAnotherSite(win('self'))).toBe(false);
    expect(framedByAnotherSite(win({ location }))).toBe(false);
  });

  it('is true in another site’s frame, where reading its address throws', () => {
    const other = {
      get location(): never {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };
    expect(framedByAnotherSite(win(other))).toBe(true);
  });

  it('shows only a link to the app', () => {
    const root = document.createElement('div');
    showFramedNotice(root, 'https://courseline.app/', 'Open Courseline');
    expect(root.children).toHaveLength(1);
    expect(root.querySelector('a')?.target).toBe('_blank');
  });
});
