import { describe, expect, it, vi } from 'vitest';
import { QueryStore } from '../context/DataContext';
import { refreshAfterSubmit } from './useAfterSubmit';

describe('refreshAfterSubmit', () => {
  it('reloads the lists that show the assignment as to do, and leaves other courses alone', async () => {
    const store = new QueryStore();
    const keys = ['assignments:1', 'assignments:12', 'assignments:all:1,2', 'assignmentGroups:1:period:3', 'plannerItems:2026-12-01:2026-12-31', 'submission:1:7', 'modules:1', 'submittedFiles:1', 'submittedFiles:12', 'assignments:2', 'courses'];
    const fetchers = Object.fromEntries(keys.map((k) => [k, vi.fn(async () => k)]));
    for (const k of keys) {
      await store.ensure(k, fetchers[k]);
      store.subscribe(k, () => {});
    }
    refreshAfterSubmit(store, 1, 7);
    await new Promise((r) => setTimeout(r, 0));
    const reloaded = keys.filter((k) => fetchers[k].mock.calls.length === 2);
    expect(reloaded).toEqual(['assignments:1', 'assignments:all:1,2', 'assignmentGroups:1:period:3', 'plannerItems:2026-12-01:2026-12-31', 'submission:1:7', 'modules:1', 'submittedFiles:1']);
  });
});
