import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQuery, type QueryResult } from '../hooks/useQuery';
import { DataProvider, QueryStore } from './DataContext';

// useQuery + DataProvider are the cache every screen relies on. These tests render a tiny probe
// component and watch how many times the fetcher runs and what the hook reports.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: ReturnType<typeof createRoot>;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const latest: { current?: QueryResult<string> } = {};
function Probe({ id, fetcher }: { id: string; fetcher: () => Promise<string> }) {
  latest.current = useQuery(`k:${id}`, fetcher);
  return null;
}
const mount = async (ui: React.ReactElement) => {
  await act(async () => root.render(<DataProvider>{ui}</DataProvider>));
};

describe('useQuery + DataProvider', () => {
  it('loads once and reports data', async () => {
    const fetcher = vi.fn().mockResolvedValue('hello');
    await mount(<Probe id="a" fetcher={fetcher} />);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(latest.current).toMatchObject({ data: 'hello', loading: false, error: undefined });
  });

  it('shares one request between components that use the same key', async () => {
    const fetcher = vi.fn().mockResolvedValue('shared');
    await mount(
      <>
        <Probe id="same" fetcher={fetcher} />
        <Probe id="same" fetcher={fetcher} />
      </>,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps different keys separate', async () => {
    const fetcher = vi.fn().mockImplementation(async () => 'x');
    await mount(
      <>
        <Probe id="one" fetcher={fetcher} />
        <Probe id="two" fetcher={fetcher} />
      </>,
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('captures a failure as `error` instead of throwing, and refetch recovers', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok');
    await mount(<Probe id="e" fetcher={fetcher} />);
    expect(latest.current?.error?.message).toBe('boom');
    expect(latest.current?.data).toBeUndefined();
    await act(async () => latest.current?.refetch());
    expect(latest.current).toMatchObject({ data: 'ok', error: undefined });
  });

  it('does not refetch fresh data on remount, but does after 5 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const fetcher = vi.fn().mockResolvedValue('v');
    await mount(<Probe id="s" fetcher={fetcher} />);
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Same provider stays mounted; remount only the consumer by swapping a sibling key back.
    await mount(<Probe id="other" fetcher={fetcher} />);
    await mount(<Probe id="s" fetcher={fetcher} />);
    expect(fetcher).toHaveBeenCalledTimes(2); // 's' (1) + 'other' (1): 's' was still fresh

    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
    await mount(<Probe id="other" fetcher={fetcher} />);
    await mount(<Probe id="s" fetcher={fetcher} />);
    expect(fetcher.mock.calls.length).toBeGreaterThan(2); // stale data is refetched
  });

  it('keeps showing the old data while a refetch is in flight', async () => {
    let release: (v: string) => void = () => {};
    const fetcher = vi.fn().mockResolvedValueOnce('first').mockImplementationOnce(() => new Promise<string>((r) => (release = r)));
    await mount(<Probe id="r" fetcher={fetcher} />);
    await act(async () => latest.current?.refetch());
    expect(latest.current).toMatchObject({ data: 'first', loading: true });
    await act(async () => release('second'));
    expect(latest.current).toMatchObject({ data: 'second', loading: false });
  });

  it('re-renders only the components whose key changed', async () => {
    let renders = 0;
    function Counted() {
      renders++;
      useQuery('k:quiet', async () => 'q');
      return null;
    }
    let release: (v: string) => void = () => {};
    await mount(
      <>
        <Counted />
        <Probe id="slow" fetcher={() => new Promise<string>((r) => (release = r))} />
      </>,
    );
    const before = renders;
    await act(async () => release('done'));
    expect(latest.current?.data).toBe('done');
    expect(renders).toBe(before);
  });
});

describe('QueryStore', () => {
  it('asks again after dropping an answer, also for a key nothing shows (the unread badge that never came)', async () => {
    const store = new QueryStore();
    let calls = 0;
    const fetcher = () => new Promise<number>((done) => setTimeout(() => done(++calls), 5));
    store.load('conversations:unread', fetcher);
    store.refreshStartingWith('conversations:'); // while the first request is on its way, and nothing listens
    await vi.waitFor(() => expect(store.get('conversations:unread')?.data).toBe(2));
  });

  it('drops an answer sent before a change made here, and asks again (an unread dot that came back)', async () => {
    const store = new QueryStore();
    let answer = (_: string[]) => {};
    const fetcher = vi.fn(() => new Promise<string[]>((done) => (answer = done)));
    store.load('list', () => Promise.resolve(['unread']));
    await vi.waitFor(() => expect(store.get('list')?.data).toEqual(['unread']));
    store.load('list', fetcher, true); // a reload on its way...
    store.update<string[]>('list', () => ['read']); // ...when the student marks it read
    answer(['unread']);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(store.get('list')?.data).toEqual(['read']);
    answer(['read']);
    await vi.waitFor(() => expect(store.get('list')?.loading).toBe(false));
    expect(store.get('list')?.data).toEqual(['read']);
  });

  it('ensure() shares a running request and then the cached copy', async () => {
    const store = new QueryStore();
    const fetcher = vi.fn().mockResolvedValue([1, 2]);
    store.load('m', fetcher);
    await expect(store.ensure('m', fetcher)).resolves.toEqual([1, 2]);
    await expect(store.ensure('m', fetcher)).resolves.toEqual([1, 2]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('ensure() rejects when the request fails, and records the error for readers', async () => {
    const store = new QueryStore();
    await expect(store.ensure('m', () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(store.get('m')?.error?.message).toBe('no');
  });

  it('prime() fills an empty slot, so a later reader does not fetch', async () => {
    const store = new QueryStore();
    store.prime('page:1:a', { body: 'x' });
    const fetcher = vi.fn().mockResolvedValue({ body: 'fetched' });
    await expect(store.ensure('page:1:a', fetcher)).resolves.toEqual({ body: 'x' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('prime() never overwrites fresh data', async () => {
    const store = new QueryStore();
    await store.ensure('k', async () => 'real');
    store.prime('k', 'primed');
    expect(store.get('k')?.data).toBe('real');
  });
});

describe('QueryStore.refreshAll', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('reloads what is on screen in place, keeping the old data visible meanwhile', async () => {
    const store = new QueryStore();
    let n = 0;
    const fetcher = vi.fn(async () => `v${++n}`);
    await store.ensure('shown', fetcher);
    const unsubscribe = store.subscribe('shown', () => {});
    store.refreshAll();
    expect(store.get('shown')).toMatchObject({ data: 'v1', loading: true }); // old data still there
    await tick();
    expect(store.get('shown')).toMatchObject({ data: 'v2', loading: false });
    unsubscribe();
  });

  it('makes data nobody is showing stale, so it loads the next time it is shown', async () => {
    const store = new QueryStore();
    const fetcher = vi.fn(async () => 'x');
    await store.ensure('hidden', fetcher);
    store.refreshAll();
    expect(fetcher).toHaveBeenCalledTimes(1); // not fetched now
    await store.ensure('hidden', fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2); // fetched when asked for again
  });

  it('a reload that reads another key through ensure() gets that key fresh, not its old copy', async () => {
    const store = new QueryStore();
    let n = 0;
    const part = vi.fn(async () => `part${++n}`);
    const whole = () => store.ensure('part', part).then((p) => `whole(${p})`);
    await store.ensure('whole', whole); // 'whole' is stored before 'part', so refreshAll meets it first
    const unsubscribe = store.subscribe('whole', () => {});
    store.refreshAll();
    await tick();
    await tick();
    expect(store.get('whole')?.data).toBe('whole(part2)');
    unsubscribe();
  });

  it('goes again after a request that was already running, which may have held old data', async () => {
    const store = new QueryStore();
    let resolveFirst!: (v: string) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<string>((r) => (resolveFirst = r))).mockResolvedValue('fresh');
    store.load('k', fetcher);
    const unsubscribe = store.subscribe('k', () => {});
    store.refreshAll();
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveFirst('old');
    await tick();
    await tick();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(store.get('k')?.data).toBe('fresh');
    unsubscribe();
  });
});

describe('QueryStore: a forced refresh while the same data is loading', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('is not dropped: the data loads again after the running request, which may hold old data', async () => {
    const store = new QueryStore();
    let resolveFirst!: (v: string) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<string>((r) => (resolveFirst = r))).mockResolvedValue('after the change');
    store.load('k', fetcher);
    store.load('k', fetcher, true); // e.g. refetch() right after submitting, while the first load is still out
    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveFirst('before the change');
    await tick();
    await tick();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(store.get('k')?.data).toBe('after the change');
  });

  it('an ordinary load while one is running still shares it', async () => {
    const store = new QueryStore();
    const fetcher = vi.fn(async () => 'x');
    store.load('k', fetcher);
    store.load('k', fetcher);
    await tick();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

// messages area
describe('QueryStore.update / refreshStartingWith', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('update() changes loaded data at once and tells readers; an empty key stays empty', async () => {
    const store = new QueryStore();
    await store.ensure('list', async () => [1, 2, 3]);
    const heard = vi.fn();
    const unsubscribe = store.subscribe('list', heard);
    store.update<number[]>('list', (l) => l.filter((n) => n !== 2));
    expect(store.get('list')?.data).toEqual([1, 3]);
    expect(heard).toHaveBeenCalledTimes(1);
    store.update<number[]>('missing', () => [9]);
    expect(store.get('missing')).toBeUndefined();
    unsubscribe();
  });

  it('refreshStartingWith() reloads shown keys with the prefix, makes hidden ones stale, leaves others alone', async () => {
    const store = new QueryStore();
    const shown = vi.fn(async () => 'a');
    const hidden = vi.fn(async () => 'b');
    const other = vi.fn(async () => 'c');
    await store.ensure('conversations:inbox', shown);
    await store.ensure('conversations:archived|', hidden);
    await store.ensure('courses', other);
    const unsubscribe = store.subscribe('conversations:inbox', () => {});
    store.subscribe('courses', () => {});
    store.refreshStartingWith('conversations:');
    await tick();
    expect(shown).toHaveBeenCalledTimes(2);
    expect(hidden).toHaveBeenCalledTimes(1);
    expect(other).toHaveBeenCalledTimes(1);
    await store.ensure('conversations:archived|', hidden);
    expect(hidden).toHaveBeenCalledTimes(2); // stale: fetched when shown again
    expect(store.keysStartingWith('conversations:')).toEqual(['conversations:inbox', 'conversations:archived|']);
    unsubscribe();
  });

  it('refreshStartingWith() takes several prefixes, and a list built from other keys gets them fresh', async () => {
    const store = new QueryStore();
    let n = 0;
    const part = vi.fn(async () => `part${++n}`);
    const whole = () => store.ensure('assignments:1', part).then((p) => `all(${p})`);
    await store.ensure('assignments:all:1', whole); // stored before its part, so it is met first
    const unsubscribe = store.subscribe('assignments:all:1', () => {});
    store.refreshStartingWith('assignments:all:', 'assignments:1');
    await tick();
    await tick();
    expect(store.get('assignments:all:1')?.data).toBe('all(part2)');
    unsubscribe();
  });
});
