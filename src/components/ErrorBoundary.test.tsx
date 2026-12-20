import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isMissingChunk } from '../lib/staleBuild';
import { ErrorBoundary } from './ErrorBoundary';
import { SendCrashReport } from './SendCrashReport';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

function show(message: string) {
  const Broken = () => {
    throw new Error(message);
  };
  act(() => root.render(<ErrorBoundary><Broken /></ErrorBoundary>));
}

describe('ErrorBoundary', () => {
  it('offers a reload when a screen of an older deploy is gone', () => {
    show('Failed to fetch dynamically imported module: https://courseline.app/assets/CalendarPage-old.js');
    expect(host.textContent).toContain('Courseline was updated');
    expect(host.querySelector('button')!.textContent).toBe('Reload');
    expect(host.textContent).not.toContain('assets/');
  });

  it('shows any other crash with a retry', () => {
    show('boom');
    expect(host.textContent).toContain('boom');
    expect(host.querySelector('button')!.textContent).toBe('Try again');
  });

  it('sends a report only when asked, after showing what it says', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    act(() => root.render(<SendCrashReport error={new Error('boom')} url="https://reports.test/" />));
    expect(host.querySelector('pre')!.textContent).toContain('Error: boom');
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Send report')!.click());
    expect(fetch).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('Report sent. Thank you.');
    vi.unstubAllGlobals();
  });

  it("knows each browser's words for a missing file", () => {
    for (const m of ['Failed to fetch dynamically imported module: x', 'error loading dynamically imported module: x', 'Importing a module script failed.', 'Unable to preload CSS for /assets/a.css'])
      expect(isMissingChunk(new Error(m))).toBe(true);
    expect(isMissingChunk(new Error('Failed to fetch'))).toBe(false);
  });
});
