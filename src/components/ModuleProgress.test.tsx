import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Module, ModuleItem } from '../api/types';
import { ItemRequirement, ModuleBadge, ModuleItemNav, moduleItemRoute, ModuleNote, moduleProgress, requirementLabel } from './ModuleProgress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setModuleItemDone = vi.fn();
const load = vi.fn();
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }), useApi: () => ({ setModuleItemDone }) }));
const sequence = vi.fn();
vi.mock('../hooks/useCanvasData', () => ({
  useRefreshModules: (courseId: number) => () => load(`modules:${courseId}`, () => {}, true),
  useModuleItemSequence: (...args: unknown[]) => sequence(...args),
}));
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile: vi.fn() }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  setModuleItemDone.mockReset().mockResolvedValue(undefined);
  load.mockReset();
  sequence.mockReset().mockReturnValue({ data: { items: [] } });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (node: React.ReactNode, at = '/') => act(async () => root.render(<MemoryRouter key={at} initialEntries={[at]}>{node}</MemoryRouter>));

const item = (o: Partial<ModuleItem>): ModuleItem => ({ id: 100, module_id: 10, position: 1, title: 'Item', type: 'Page', ...o }) as ModuleItem;
const mod = (o: Partial<Module>): Module => ({ id: 10, name: 'Week 2', position: 2, ...o }) as Module;

describe('requirementLabel', () => {
  it('names each Canvas requirement, with the score when there is one', () => {
    expect(requirementLabel(undefined)).toBeNull();
    expect(requirementLabel({ type: 'must_view' })).toBe('View');
    expect(requirementLabel({ type: 'must_submit' })).toBe('Submit');
    expect(requirementLabel({ type: 'must_contribute' })).toBe('Contribute');
    expect(requirementLabel({ type: 'min_score', min_score: 7.5 })).toBe('Score at least 7.5');
    expect(requirementLabel({ type: 'min_percentage', min_percentage: 80 })).toBe('Score at least 80%');
    expect(requirementLabel({ type: 'must_mark_done' })).toBe('Mark as done');
    expect(requirementLabel({ type: 'something_new' })).toBeNull();
  });
});

describe('moduleProgress', () => {
  it('counts only items with a requirement', () => {
    const m = mod({ items: [item({ completion_requirement: { type: 'must_view', completed: true } }), item({ completion_requirement: { type: 'must_submit' } }), item({})] });
    expect(moduleProgress(m)).toEqual({ done: 1, total: 2 });
  });
});

describe('moduleItemRoute', () => {
  it('opens assignments, discussions, quizzes and pages in Courseline, the rest nowhere', () => {
    expect(moduleItemRoute(item({ type: 'Assignment', content_id: 5 }), 3)).toBe('/courses/3/assignments/5?module_item_id=100');
    expect(moduleItemRoute(item({ type: 'Discussion', content_id: 6 }), 3)).toBe('/courses/3/discussions/6?module_item_id=100');
    expect(moduleItemRoute(item({ type: 'Page', page_url: 'read me' }), 3)).toBe('/courses/3?page=read%20me');
    expect(moduleItemRoute(item({ type: 'ExternalTool' }), 3)).toBeNull();
  });
});

describe('ModuleBadge and ModuleNote', () => {
  it('shows progress, then Completed', async () => {
    await render(<ModuleBadge module={mod({ state: 'started', items: [item({ completion_requirement: { type: 'must_view', completed: true } }), item({ completion_requirement: { type: 'must_submit' } })] })} />);
    expect(host.textContent).toBe('1 of 2 done');
    await render(<ModuleBadge module={mod({ state: 'completed', items: [item({ completion_requirement: { type: 'must_view', completed: true } })] })} />);
    expect(host.textContent).toContain('Completed');
  });

  it('says nothing of completion in a unit the teacher set no requirements for (Canvas calls it completed)', async () => {
    await render(<ModuleBadge module={mod({ state: 'completed', items: [item({})] })} />);
    expect(host.textContent).toBe('');
    await render(<ModuleBadge module={mod({ state: 'locked', items: [item({})] })} />);
    expect(host.textContent).toContain('locked');
  });

  it('explains a lock: the date and the units to finish first', async () => {
    const first = mod({ id: 9, name: 'Week 1' });
    await render(<ModuleNote module={mod({ state: 'locked', unlock_at: '2999-01-01T00:00:00Z', prerequisite_module_ids: [9], require_sequential_progress: true })} modules={[first]} />);
    expect(host.textContent).toContain('Locked until');
    expect(host.textContent).toContain('Complete first: Week 1');
    expect(host.textContent).toContain('Complete the items in order.');
  });

  it('says nothing for an open unit without conditions', async () => {
    await render(<ModuleNote module={mod({ state: 'unlocked' })} modules={[]} />);
    expect(host.textContent).toBe('');
  });
});

describe('ItemRequirement', () => {
  it('marks an item done and undoes it, reloading the modules each time', async () => {
    await render(<ItemRequirement item={item({ completion_requirement: { type: 'must_mark_done', completed: false } })} courseId={3} />);
    await act(async () => host.querySelector('button')!.click());
    expect(setModuleItemDone).toHaveBeenLastCalledWith(3, 10, 100, true);
    expect(load).toHaveBeenCalledWith('modules:3', expect.any(Function), true);

    await render(<ItemRequirement item={item({ completion_requirement: { type: 'must_mark_done', completed: true } })} courseId={3} />);
    expect(host.textContent).toContain('Marked done');
    await act(async () => host.querySelector('button')!.click());
    expect(setModuleItemDone).toHaveBeenLastCalledWith(3, 10, 100, false);
  });

  it('says so when Canvas refuses', async () => {
    setModuleItemDone.mockRejectedValue(new Error('403'));
    await render(<ItemRequirement item={item({ completion_requirement: { type: 'must_mark_done' } })} courseId={3} />);
    await act(async () => host.querySelector('button')!.click());
    expect(host.textContent).toContain('Canvas did not save that.');
  });

  it('shows a check on a met requirement', async () => {
    await render(<ItemRequirement item={item({ completion_requirement: { type: 'must_view', completed: true } })} courseId={3} />);
    expect(host.textContent).toContain('View');
    expect(host.textContent).toContain('Requirement met');
  });
});

describe('ModuleItemNav', () => {
  it('links the items before and after, asking by the module row it came from when there is one', async () => {
    sequence.mockReturnValue({ data: { items: [{ prev: item({ id: 99, type: 'Page', title: 'Intro', page_url: 'intro' }), current: item({}), next: item({ id: 101, type: 'Assignment', title: 'Essay', content_id: 7 }) }] } });
    await render(<ModuleItemNav courseId={3} assetType="Assignment" assetId={5} />, '/courses/3/assignments/5?module_item_id=100');
    expect(sequence).toHaveBeenLastCalledWith(3, 'ModuleItem', '100');
    const hrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/courses/3?page=intro', '/courses/3/assignments/7?module_item_id=101']);
    expect(host.textContent).toContain('Previous');
    expect(host.textContent).toContain('Essay');
  });

  it('shows nothing when the item is in no module, and never on an announcement', async () => {
    await render(<ModuleItemNav courseId={3} assetType="Assignment" assetId={5} />, '/courses/3/assignments/5');
    expect(sequence).toHaveBeenLastCalledWith(3, 'Assignment', 5);
    expect(host.textContent).toBe('');
    await render(<ModuleItemNav courseId={3} assetType="Discussion" assetId={6} />, '/courses/3/announcements/6');
    expect(sequence).toHaveBeenLastCalledWith(3, 'Discussion', null);
  });
});
