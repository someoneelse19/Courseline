// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useResultsHidden } from './useCanvasData';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cache: Record<string, { data: unknown }> = {};
vi.mock('../context/DataContext', async (real) => ({ ...(await real<object>()), useQueryStore: () => ({ get: (key: string) => cache[key] }) }));

function hidden(quizId: number | null) {
  let said: boolean | undefined;
  const Ask = () => ((said = useResultsHidden(1, quizId)), null);
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Ask />));
  act(() => root.unmount());
  return said;
}

it('knows a quiz that never shows its results only from what was read before', () => {
  expect(hidden(null)).toBe(false);
  expect(hidden(60)).toBe(false);
  cache['courseQuizzes:1'] = { data: [{ id: 60, hide_results: 'always' }, { id: 61, hide_results: 'until_after_last_attempt' }, { id: 62, hide_results: null }] };
  expect([60, 61, 62, 63].map(hidden)).toEqual([true, false, false, false]);
  cache['quiz:1:60'] = { data: { id: 60, hide_results: null } }; // its own page, the fuller answer
  expect(hidden(60)).toBe(false);
});
