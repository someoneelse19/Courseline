// Units, pages and course files endpoints.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';
import { CanvasApiError } from '../client';

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });
const err = (status: number, message: string) => new Response(JSON.stringify({ errors: [{ message }] }), { status });

describe('getCourseFiles', () => {
  it('returns null (not an error) when the course hides its Files tab', async () => {
    installFetch(() => err(401, 'user not authorized to perform that action'));
    expect(await api().getCourseFiles(1)).toBeNull();
  });
  it('still throws for real failures', async () => {
    installFetch(() => new Response('', { status: 500 }));
    await expect(api().getCourseFiles(1)).rejects.toBeInstanceOf(CanvasApiError);
  });
});

describe('getModules', () => {
  it('refetches the items of modules where Canvas dropped them (more than 50 items)', async () => {
    const { calls } = installFetch(
      ({ url }) =>
        url.pathname === '/api/v1/courses/1/modules'
          ? json([
              { id: 10, name: 'small', position: 1, items_count: 1, items: [{ id: 1, title: 'a' }] },
              { id: 11, name: 'big', position: 2, items_count: 60 },
              { id: 12, name: 'empty', position: 3, items_count: 0 },
            ])
          : undefined,
      ({ url }) => (url.pathname === '/api/v1/courses/1/modules/11/items' ? json([{ id: 99, title: 'late' }]) : undefined),
    );
    const modules = await api().getModules(1);
    expect(modules[1].items).toEqual([{ id: 99, title: 'late' }]);
    expect(modules[0].items).toHaveLength(1);
    expect(modules[2].items).toBeUndefined();
    expect(calls.filter((c) => c.url.pathname.endsWith('/items'))).toHaveLength(1);
  });
});

describe('getPages', () => {
  const page = (slug: string, id: number, body = `<p>${slug}</p>`) => ({ title: slug, url: slug, page_id: id, body });

  it('uses the normal index when it is available', async () => {
    installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? json([{ url: 'a' }, { url: 'b' }]) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/a' ? json(page('a', 1)) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/b' ? json(page('b', 2)) : undefined),
    );
    expect((await api().getPages(1)).map((p) => p.url)).toEqual(['a', 'b']);
  });

  it('leaves out one page Canvas refuses, instead of failing the whole list (bug 9)', async () => {
    installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? json([{ title: 'a', url: 'a', page_id: 1 }, { title: 'b', url: 'b', page_id: 2 }]) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/a' ? err(403, 'locked') : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/b' ? json(page('b', 2)) : undefined),
    );
    expect((await api().getPages(1)).map((p) => p.url)).toEqual(['b']);
  });

  it('takes bodies from the index (include[]=body) and fetches only the pages that come without one', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? json([page('a', 1), { title: 'b', url: 'b', page_id: 2 }]) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/b' ? json(page('b', 2)) : undefined),
    );
    const pages = await api().getPages(1);
    expect(pages.map((p) => p.body)).toEqual(['<p>a</p>', '<p>b</p>']);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['body']);
    expect(calls.map((c) => c.url.pathname)).toEqual(['/api/v1/courses/1/pages', '/api/v1/courses/1/pages/b']);
  });

  it('in discovery mode, uses the modules list it is given and does not refetch the front page', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? err(404, 'disabled') : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/front_page' ? json(page('home', 1)) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/intro' ? json(page('intro', 10)) : undefined),
    );
    const modules = [{ id: 1, name: 'U1', position: 1, items: [{ id: 1, module_id: 1, position: 1, title: 'Intro', type: 'Page', page_url: 'intro' }] }];
    const pages = await api().getPages(1, async () => modules);
    expect(pages.map((p) => p.page_id).sort()).toEqual([1, 10]);
    expect(calls.some((c) => c.url.pathname.endsWith('/modules'))).toBe(false);
    expect(calls.some((c) => c.url.pathname.endsWith('/pages/home'))).toBe(false);
  });

  it('discovers pages itself when the Pages tab is disabled (index 404s), and de-duplicates', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages' ? err(404, 'That page has been disabled for this course') : undefined),
      ({ url }) =>
        url.pathname === '/api/v1/courses/1/modules'
          ? json([{ id: 1, name: 'U1', position: 1, items_count: 2, items: [{ id: 1, type: 'Page', page_url: 'intro' }, { id: 2, type: 'File' }] }])
          : undefined,
      ({ url }) =>
        url.pathname === '/api/v1/courses/1/front_page'
          ? json(page('home', 1, '<a href="/courses/1/pages/second-page">s</a> <a href="/courses/1/pages/old-second">o</a> <a href="/courses/1/pages/gone">g</a>'))
          : undefined,
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/intro' ? json(page('intro', 10)) : undefined),
      ({ url }) => (url.pathname === '/api/v1/courses/1/pages/home' ? json(page('home', 1)) : undefined),
      // Two different slugs that are really the same page (renamed): must collapse to one.
      ({ url }) => (['second-page', 'old-second'].some((s) => url.pathname.endsWith('/' + s)) ? json(page('second-page', 7)) : undefined),
      // A linked page that no longer exists is skipped, not fatal (the default 404 route handles it).
    );
    const pages = await api().getPages(1);
    expect(pages.map((p) => p.page_id).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 7, 10]);
    expect(calls.some((c) => c.url.pathname.endsWith('/pages/gone'))).toBe(true);
  });

  it('does not swallow unrelated failures', async () => {
    installFetch(() => new Response('', { status: 500 }));
    await expect(api().getPages(1)).rejects.toMatchObject({ kind: 'server' });
  });
});

describe('module progress and the item sequence', () => {
  it('reads module state, prerequisites and item requirements as Canvas sends them', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/3/modules'
        ? json([
            {
              id: 10,
              name: 'Week 2',
              position: 2,
              state: 'locked',
              unlock_at: '2026-12-20T08:00:00Z',
              prerequisite_module_ids: [9],
              require_sequential_progress: true,
              items_count: 1,
              items: [
                { id: 100, module_id: 10, position: 1, title: 'Read me', type: 'Page', page_url: 'read-me', completion_requirement: { type: 'must_mark_done', completed: false }, content_details: { locked_for_user: true, lock_explanation: 'This page is locked until <b>Dec 20</b>.' } },
              ],
            },
          ])
        : undefined,
    );
    const [m] = await api().getModules(3);
    expect(calls[0].url.searchParams.getAll('include[]')).toEqual(['items', 'content_details']);
    expect(m).toMatchObject({ state: 'locked', prerequisite_module_ids: [9], require_sequential_progress: true });
    expect(m.items?.[0].completion_requirement).toEqual({ type: 'must_mark_done', completed: false });
    expect(m.items?.[0].content_details?.locked_for_user).toBe(true);
  });

  it('marks an item done with PUT and undoes it with DELETE', async () => {
    const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/courses/3/modules/10/items/100/done' ? new Response(null, { status: 204 }) : undefined));
    await api().setModuleItemDone(3, 10, 100, true);
    await api().setModuleItemDone(3, 10, 100, false);
    expect(calls.map((c) => c.init?.method)).toEqual(['PUT', 'DELETE']);
  });

  it('asks for the sequence by asset, and treats a 404 as not in a module', async () => {
    const seq = { items: [{ prev: null, current: { id: 100, module_id: 10, position: 1, title: 'A', type: 'Assignment', content_id: 5 }, next: { id: 101, module_id: 10, position: 2, title: 'B', type: 'Page', page_url: 'b' } }], modules: [{ id: 10, name: 'Week 2' }] };
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/courses/3/module_item_sequence' ? (url.searchParams.get('asset_id') === '5' ? json(seq) : err(404, 'not found')) : undefined,
    );
    expect(await api().getModuleItemSequence(3, 'Assignment', 5)).toEqual(seq);
    expect(calls[0].url.searchParams.get('asset_type')).toBe('Assignment');
    expect(await api().getModuleItemSequence(3, 'Discussion', 6)).toEqual({ items: [] });
  });
});

// messages area
