import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MiniRing, ScoreRing } from './GradeCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('rings past 100%', () => {
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));
  const shadow = (ui: React.ReactNode) => {
    act(() => root.render(ui));
    return host.querySelector('[data-overlap]');
  };

  it('shows the overlap only past a full ring', () => {
    expect(shadow(<ScoreRing share={0.97} value="97%" />)).toBeNull();
    expect(shadow(<ScoreRing share={1} value="100%" />)).toBeNull();
    expect(shadow(<ScoreRing share={1.95} value="195%" />)).not.toBeNull();
    expect(shadow(<MiniRing score={100} />)).toBeNull();
    expect(shadow(<MiniRing score={116} />)).not.toBeNull();
  });

  it('puts the shadow where the second lap ends', () => {
    expect(shadow(<ScoreRing share={1.25} value="125%" />)!.querySelector('circle')!.getAttribute('transform')).toBe('rotate(90 60 60)');
  });

  it('draws nothing but the track at 0', () => {
    act(() => root.render(<ScoreRing share={0} value="0%" />));
    expect(host.querySelectorAll('circle')).toHaveLength(1);
  });
});
