import { act } from 'react';

// Driving components/Select.tsx in tests: it is a button with role "combobox", and its list is drawn at the end of the
// page (or of the dialog it is in), so it is looked for in the whole document.

/** The dropdown with this name (the first one without). */
export const dropdown = (label?: string): HTMLButtonElement | null =>
  [...document.querySelectorAll<HTMLButtonElement>('button[role="combobox"]')].find((b) => !label || b.getAttribute('aria-label') === label) ?? null;

const listed = () => [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')];

/** Opens it, reads its options, and closes it. */
export async function optionsOf(select: HTMLElement): Promise<(string | null)[]> {
  await act(async () => select.click());
  const labels = listed().map((o) => o.textContent);
  await act(async () => select.click());
  return labels;
}

/** Opens it and picks the option with this text. */
export async function choose(select: HTMLElement, option: string): Promise<void> {
  await act(async () => select.click());
  const found = listed().find((o) => o.textContent === option);
  if (!found) throw new Error(`No option "${option}" among: ${listed().map((o) => o.textContent).join(', ')}`);
  await act(async () => found.click());
}
