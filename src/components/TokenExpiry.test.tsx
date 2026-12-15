import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayFromToday, saveTokenExpiry } from '../lib/tokenExpiry';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let source: 'token' | 'extension' = 'token';
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source }) }));
const { TokenExpiryBanner, TokenExpirySetting } = await import('./TokenExpiry');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  localStorage.clear();
  source = 'token';
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (node: React.ReactNode) => act(() => root.render(<MemoryRouter>{node}</MemoryRouter>));

describe('TokenExpiryBanner', () => {
  it('says nothing more than a week before, or without a day', () => {
    show(<TokenExpiryBanner />);
    expect(host.textContent).toBe('');
    act(() => saveTokenExpiry(dayFromToday(8)));
    expect(host.textContent).toBe('');
  });

  it('warns from a week before, with the way to a new token, and can be dismissed', () => {
    saveTokenExpiry(dayFromToday(3));
    show(<TokenExpiryBanner />);
    expect(host.querySelector('[role=status]')!.textContent).toContain('expires in 3 days');
    expect(host.querySelector('a')!.getAttribute('href')).toBe('/settings?tab=connection');
    act(() => (host.querySelector('button') as HTMLButtonElement).click());
    expect(host.textContent).toBe('');
  });

  it('says when it has expired, and nothing in extension mode', () => {
    saveTokenExpiry(dayFromToday(-2));
    show(<TokenExpiryBanner />);
    expect(host.textContent).toContain('expired on');
    source = 'extension';
    show(<TokenExpiryBanner key="again" />);
    expect(host.textContent).toBe('');
  });
});

describe('TokenExpirySetting', () => {
  it('changes the day, which the banner follows', () => {
    show(
      <>
        <TokenExpiryBanner />
        <TokenExpirySetting />
      </>,
    );
    expect(host.textContent).toContain('does not know when this token expires');
    const input = host.querySelector('input[type=date]') as HTMLInputElement;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
      setValue.call(input, dayFromToday(1));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(host.textContent).toContain('expires tomorrow');
    expect(host.textContent).toContain('The token expires on');
  });
});
