import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DataProvider } from '../../context/DataContext';
import { useAttemptQuestions } from './quizzes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let saved = 'first';
const api = { getAttemptQuestions: vi.fn(async () => [{ id: 1, answer: saved }]) };
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token' }) }));

function Attempt() {
  const questions = useAttemptQuestions(900, 1);
  return <p>{questions.data ? String(questions.data[0].answer) : 'loading'}</p>;
}

it('an attempt opened again shows the answers Canvas has now, never the ones from the last time', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const show = (open: boolean) => root.render(<DataProvider>{open && <Attempt />}</DataProvider>);
  await act(async () => show(true));
  expect(host.textContent).toBe('first');
  await act(async () => show(false));
  saved = 'second';
  act(() => show(true));
  expect(host.textContent).toBe('loading');
  await act(async () => {});
  expect(host.textContent).toBe('second');
  await act(async () => show(true)); // drawn again while open: not asked again
  expect(api.getAttemptQuestions).toHaveBeenCalledTimes(2);
  act(() => root.unmount());
});
