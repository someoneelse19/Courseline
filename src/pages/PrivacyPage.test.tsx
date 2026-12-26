import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import App from '../App';
import { LanguageProvider } from '../context/LanguageContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ onForm: () => {}, status: 'unauthenticated', error: null, login: vi.fn() }) }));
vi.mock('../context/PullContext', () => ({ usePull: () => ({ requestSync: vi.fn() }) }));

it('the privacy page can be read without signing in, and the sign-in page links to it', async () => {
  for (const [at, wanted] of [['/privacy', 'a[href="/"]'], ['/', 'a[href="/privacy"]']]) {
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<MemoryRouter initialEntries={[at]}><LanguageProvider><App /></LanguageProvider></MemoryRouter>));
    expect(host.querySelector(wanted)).not.toBeNull();
    expect(host.textContent?.includes('api.courseline.app')).toBe(at === '/privacy');
    act(() => root.unmount());
  }
});
