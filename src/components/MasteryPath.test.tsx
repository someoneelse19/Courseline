// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MasteryPaths, ModuleItem } from '../api/types';
import { MasteryPathRow } from './MasteryPath';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { selectMasteryPath: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useApi: () => api }));
const refreshMatching = vi.fn();
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ refreshMatching }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  api.selectMasteryPath.mockReset().mockResolvedValue({});
  refreshMatching.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const item = { id: 9, module_id: 4, position: 1, title: 'Unit quiz', type: 'Quiz' } as ModuleItem;
const sets = [
  { id: 1, position: 1, assignment_set_associations: [{ assignment_id: 11, model: { id: 11, name: 'Challenge essay', points_possible: 10 } }] },
  { id: 2, position: 2, assignment_set_associations: [{ assignment_id: 21, model: { id: 21, name: 'Review worksheet', points_possible: 5 } }] },
];
const render = (paths: MasteryPaths) => act(async () => root.render(<MemoryRouter><ul><MasteryPathRow courseId={1} item={item} paths={paths} /></ul></MemoryRouter>));
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);

describe('MasteryPathRow', () => {
  it('offers each set, and chooses one after a confirmation, then refreshes the unit', async () => {
    await render({ locked: false, assignment_sets: sets, selected_set_id: null });
    expect(host.textContent).toContain('Option 1');
    expect(host.querySelector('a[href="/courses/1/assignments/21"]')?.textContent).toBe('Review worksheet');
    const chooseSecond = [...host.querySelectorAll('li')].find((li) => li.textContent?.startsWith('Option 2'))!.querySelector('button')!;
    await act(async () => void chooseSecond.click());
    expect(api.selectMasteryPath).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Canvas may not let you change this later.');
    await act(async () => void button('Choose')!.click());
    expect(api.selectMasteryPath).toHaveBeenCalledWith(1, 4, 9, 2);
    const refreshed = refreshMatching.mock.calls[0][0] as (key: string) => boolean;
    expect(refreshed('modules:1')).toBe(true);
  });

  it('shows the chosen set, the one a score gave, and waits for the grade while locked', async () => {
    await render({ locked: false, assignment_sets: sets, selected_set_id: 1 });
    expect(host.textContent).toContain('You chose these assignments:');
    expect(host.textContent).toContain('Challenge essay');
    expect(host.textContent).not.toContain('Review worksheet');
    expect(button('Choose this path')).toBeUndefined();
    await render({ locked: false, assignment_sets: [sets[1]] });
    expect(host.textContent).toContain('Your score unlocked these assignments:');
    await render({ locked: true, assignment_sets: sets });
    expect(host.textContent).toContain('it opens once this is graded');
    expect(host.textContent).not.toContain('Challenge essay');
  });

  it("shows Canvas's refusal and keeps the choice open", async () => {
    api.selectMasteryPath.mockRejectedValue(new Error('Not allowed'));
    await render({ locked: false, assignment_sets: sets });
    await act(async () => void button('Choose this path')!.click());
    await act(async () => void button('Choose')!.click());
    expect(host.textContent).toContain('Not allowed');
    expect(button('Choose')).toBeDefined();
  });

  it('shows nothing when the score unlocks nothing', async () => {
    await render({ locked: false, assignment_sets: [] });
    expect(host.querySelector('li')).toBeNull();
  });
});
