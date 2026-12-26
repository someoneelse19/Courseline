import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '../../context/ThemeContext';
import { CodeViewer } from './CodeViewer';

// A code file: the editor (Monaco, from a CDN) is a stand-in that says which theme it was given.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@monaco-editor/react', () => ({
  default: ({ theme, value, loading }: { theme: string; value: string; loading: ReactNode }) => (
    <div data-theme={theme}>
      {value}
      {loading}
    </div>
  ),
}));

const root = createRoot(document.body.appendChild(document.createElement('div')));
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('is light or dark as the app is, also when that changes while it is open, and waits with the app’s own spinner', async () => {
  localStorage.setItem('theme', 'light');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('print(1)')));
  let theme!: ReturnType<typeof useTheme>;
  const Theme = () => ((theme = useTheme()), null);
  await act(async () =>
    root.render(
      <ThemeProvider>
        <Theme />
        <CodeViewer fileUrl="blob:x" fileName="a.py" zoom={1} />
      </ThemeProvider>,
    ),
  );
  const editor = () => document.querySelector('[data-theme]');
  for (let i = 0; i < 100 && !editor(); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  expect(editor()!.textContent).toContain('print(1)');
  expect(editor()!.querySelector('[role=status]')).not.toBeNull();
  expect(editor()!.getAttribute('data-theme')).toBe('light');
  await act(async () => theme.setChoice('dark'));
  expect(editor()!.getAttribute('data-theme')).toBe('vs-dark');
});
