import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CourseSearch } from './CourseSearch';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const asked: string[] = [];
const openFile = vi.fn();
vi.mock('../hooks/useCanvasData', () => ({
  useCourseSearch: (_courseId: number, query: string) => {
    asked.push(query);
    return query
      ? {
          data: {
            via: 'local',
            results: [
              { kind: 'page', title: 'Week 1', snippet: 'About cells', to: '/courses/3?page=week-1' },
              { kind: 'file', title: 'notes.pdf', snippet: 'notes.pdf', file: { url: 'https://school.test/f', name: 'notes.pdf' } },
            ],
          },
        }
      : { data: null };
  },
}));
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile }) }));

describe('CourseSearch', () => {
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    vi.useFakeTimers();
    asked.length = 0;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('searches once typing settles, shows the results under the field, and opens them in the app', async () => {
    await act(async () =>
      root.render(
        <MemoryRouter>
          <CourseSearch courseId={3} />
        </MemoryRouter>,
      ),
    );
    const input = host.querySelector('input')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, 'cells');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(asked).not.toContain('cells'); // still typing
    await act(async () => vi.advanceTimersByTime(400));
    expect(asked.at(-1)).toBe('cells');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/courses/3?page=week-1');
    expect(host.textContent).toContain('About cells');

    const file = [...host.querySelectorAll('button')].find((b) => b.textContent === 'notes.pdf')!;
    await act(async () => file.click());
    expect(openFile).toHaveBeenCalledWith('https://school.test/f', 'notes.pdf');
    expect(host.querySelector('input')!.value).toBe(''); // the field cleared
    expect(host.textContent).not.toContain('About cells'); // and the panel closed
  });
});
