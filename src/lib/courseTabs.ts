// Which of the tabs that only some courses have (Discussions, Syllabus, Tools) each course had last time, so that they
// stand in their place at once instead of coming in between the others when Canvas has answered. Per student
// (draftOwner in lib/editorHtml.ts), in this browser; logging out deletes it.

export const SOMETIMES = ['discussions', 'syllabus', 'tools'] as const;
export type SometimesTab = (typeof SOMETIMES)[number];

const PREFIX = 'courseline.courseTabs.';

function read(owner: string): Record<string, unknown> {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + owner) ?? '{}') as unknown;
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The tabs this course had; none when it was never opened here. */
export function rememberedTabs(owner: string, courseId: number): SometimesTab[] {
  const tabs = read(owner)[courseId];
  return Array.isArray(tabs) ? SOMETIMES.filter((tab) => tabs.includes(tab)) : [];
}

export function rememberTabs(owner: string, courseId: number, tabs: SometimesTab[]): void {
  const all = read(owner);
  if (JSON.stringify(all[courseId]) === JSON.stringify(tabs)) return;
  try {
    localStorage.setItem(PREFIX + owner, JSON.stringify({ ...all, [courseId]: tabs }));
  } catch {
    /* storage full or blocked: the tabs come in when Canvas has answered */
  }
}

/** Logging out. Null: everybody's. */
export function forgetTabs(owner: string | null): void {
  try {
    for (const key of Object.keys(localStorage)) if (owner === null ? key.startsWith(PREFIX) : key === PREFIX + owner) localStorage.removeItem(key);
  } catch {
    /* storage blocked: nothing is kept there either */
  }
}
