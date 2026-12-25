/** The keys that send, as a real keyboard reports them: Shift goes down, Enter with it, Shift comes up. False: something handled the Enter. */
export function pressShiftEnter(on: Element): boolean {
  const press = (type: string, key: string, shiftKey: boolean) => on.dispatchEvent(new KeyboardEvent(type, { key, shiftKey, bubbles: true, cancelable: true }));
  press('keydown', 'Shift', true);
  const free = press('keydown', 'Enter', true);
  press('keyup', 'Shift', false);
  return free;
}
