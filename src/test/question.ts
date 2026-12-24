import { act } from 'react';

// Answering components/Question.tsx in tests: it is drawn at the end of the page, outside what the test rendered.

const box = () => document.querySelector<HTMLElement>('[role="alertdialog"]');

/** The text of the question on screen, or null. */
export const question = (): string | null => box()?.querySelector('#question-text')?.textContent ?? null;

/** Presses this button of the question ("Delete", "Cancel"), and returns what it asked. */
export async function answer(button: string): Promise<string> {
  const text = question();
  const found = [...(box()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === button && !b.hasAttribute('aria-label'));
  if (text === null || !found) throw new Error(`No question with the button "${button}" (${box()?.textContent ?? 'no question'})`);
  await act(async () => found.click());
  return text;
}
