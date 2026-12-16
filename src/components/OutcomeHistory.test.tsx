// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutcomeAttempt } from '../api/types';
import { OutcomeHistory } from './OutcomeHistory';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let history: { data?: OutcomeAttempt[] | null; error?: Error; refetch: () => void };
const asked: unknown[][] = [];
vi.mock('../hooks/useCanvasData', () => ({
  useOutcomeHistory: (...args: unknown[]) => {
    asked.push(args);
    return history;
  },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 5 }, baseUrl: 'https://school.test' }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  asked.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = () => act(async () => root.render(<OutcomeHistory courseId={3} outcomeId={11} />));

describe('OutcomeHistory', () => {
  it('lists each past result with what it was on, its day and score', async () => {
    history = {
      refetch: vi.fn(),
      data: [
        { id: '2', score: 3, possible: 4, assessedAt: '2026-11-20T10:00:00Z', on: 'Essay 2', url: '/courses/3/assignments/8' },
        { id: '1', score: 2, assessedAt: undefined },
      ],
    };
    await render();
    expect(asked[0]).toEqual([3, 5, 11, true]);
    const link = host.querySelector('a');
    expect(link?.textContent).toBe('Essay 2');
    expect(link?.getAttribute('href')).toBe('https://school.test/courses/3/assignments/8');
    expect(host.textContent).toContain('3 of 4');
    expect(host.textContent).toContain('An assessment');
  });

  it('says when the school does not let students see them, or there are none', async () => {
    history = { refetch: vi.fn(), data: null };
    await render();
    expect(host.textContent).toContain('Your school does not let students see past results.');
    history = { refetch: vi.fn(), data: [] };
    await render();
    expect(host.textContent).toContain('No past results.');
  });
});
