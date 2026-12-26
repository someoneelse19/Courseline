import { useSyncExternalStore } from 'react';

// What a student has typed and not sent, for as long as this tab is open (useUnsaved in context/TrailContext.tsx). It
// belongs to one student (draftOwner in lib/editorHtml.ts) and outlives a sign-in that ends by itself: logged out in
// another tab, or a token Canvas no longer takes. When the same student signs in again here, it is back in its box;
// nobody else ever gets it. Logging out in this tab deletes it. Never in storage: this may be a shared computer.

/** One student's. A value that is a function says, when asked, whether there is something unsent (a quiz's answers). */
export class Unsent {
  private kept = new Map<string, unknown>();
  get = (id: string) => this.kept.get(id);
  has = (id: string) => this.kept.has(id);
  set(id: string, value: unknown) {
    this.kept.set(id, value);
    changed();
  }
  delete(id: string) {
    if (this.kept.delete(id)) changed();
  }
  any = () => [...this.kept.values()].some((v) => typeof v !== 'function' || !!(v as () => boolean)());
}

const students = new Map<string, Unsent>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** This student's; without one (the extension, a test) a store of its own, gone with who asked. */
export function unsentOf(owner: string | null): Unsent {
  const known = owner !== null && students.get(owner);
  if (known) return known;
  const made = new Unsent();
  if (owner !== null) students.set(owner, made);
  return made;
}

/** Logging out here: what is still on its way and fails after this is not kept either. Null: everybody's. */
export function forgetUnsent(owner: string | null): void {
  if (owner === null) students.clear();
  else students.delete(owner);
  changed();
}

/** Whether something unsent of this student is kept here. */
export const hasUnsent = (owner: string): boolean => !!students.get(owner)?.any();

const subscribe = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));

/** Whether something unsent is kept here of anybody but `owner` (null: of anybody). */
export const useUnsentOfOthers = (owner: string | null): boolean => useSyncExternalStore(subscribe, () => [...students].some(([o, its]) => o !== owner && its.any()));
