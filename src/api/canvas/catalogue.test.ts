import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';
import { toCatalogueCourse, toEpubExport } from './courses';

// What only some schools have on (api/canvas/courses.ts): the public course catalogue and ePub copies of a course.

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });

describe('course catalogue', () => {
  it('searches by name, keeps what it shows, and says when there are more', async () => {
    const { calls } = installFetch(({ url }) =>
      url.pathname === '/api/v1/search/all_courses'
        ? json(
            [
              { course: { id: 5, name: 'Open Robotics', course_code: 'ROB', public_description: 'Build one.', open_enrollment: true, syllabus_body: '<p>long</p>' } },
              { id: 6, name: 'Chess club', self_enrollment: true, self_enrollment_code: 'ABC123' },
              { course: { name: 'no id' } },
            ],
            { headers: { Link: '<https://school.test/api/v1/search/all_courses?page=2>; rel="next"' } },
          )
        : undefined,
    );
    const found = await api().searchCatalogue('  robot ');
    expect(calls[0].url.searchParams.get('search')).toBe('robot');
    expect(calls[0].url.searchParams.get('per_page')).toBe('30');
    expect(found.more).toBe(true);
    expect(found.courses.map((c) => c.id)).toEqual([5, 6]);
    expect(found.courses[0]).not.toHaveProperty('syllabus_body');
    expect(found.courses[1].self_enrollment_code).toBe('ABC123');
  });

  it('asks without a search when there is none, and is empty where the school has no catalogue', async () => {
    const { calls } = installFetch(() => new Response('{"errors":[]}', { status: 401 }));
    expect(await api().searchCatalogue('', 1)).toEqual({ courses: [], more: false });
    expect(calls[0].url.searchParams.has('search')).toBe(false);
  });

  it('reads a course record with or without its wrapper', () => {
    expect(toCatalogueCourse({ course: { id: 1, name: 'A' } })).toMatchObject({ id: 1, name: 'A' });
    expect(toCatalogueCourse({ id: 2, name: 'B' })).toMatchObject({ id: 2, name: 'B' });
    expect(toCatalogueCourse(null)).toBeNull();
    expect(toCatalogueCourse({ id: '3', name: 'C' })).toBeNull();
  });
});

describe('ePub copies', () => {
  it('lists the courses Canvas offers an ePub for, wrapped or not', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/epub_exports' ? json({ courses: [{ id: 7, name: 'Physics', epub_export: null }] }) : undefined));
    expect(await api().getEpubCourses()).toEqual([{ id: 7, name: 'Physics', epub_export: null }]);
    vi.unstubAllGlobals();
    installFetch(({ url }) => (url.pathname === '/api/v1/epub_exports' ? json([{ id: 8 }]) : undefined));
    expect(await api().getEpubCourses()).toEqual([{ id: 8 }]);
  });

  it('is empty where the school has ePub exports off', async () => {
    installFetch(() => new Response('{"message":"ePub export feature is disabled."}', { status: 403 }));
    expect(await api().getEpubCourses()).toEqual([]);
  });

  it('starts a copy and asks how it is going', async () => {
    const { calls } = installFetch(({ url, init }) => {
      if (url.pathname === '/api/v1/courses/7/epub_exports' && init?.method === 'POST') return json({ id: 7, name: 'Physics', epub_export: { id: 3, workflow_state: 'created' } });
      if (url.pathname === '/api/v1/courses/7/epub_exports/3') return json({ id: 3, workflow_state: 'generated', attachment: { url: 'https://school.test/files/9/download' } });
    });
    expect(await api().startEpubExport(7)).toEqual({ id: 3, workflow_state: 'created' });
    expect((await api().getEpubExport(7, 3))?.workflow_state).toBe('generated');
    expect(calls.map((c) => c.init?.method ?? 'GET')).toEqual(['POST', 'GET']);
  });

  it('reads either answer shape', () => {
    expect(toEpubExport({ id: 7, epub_export: { id: 3, workflow_state: 'exporting' } })).toEqual({ id: 3, workflow_state: 'exporting' });
    expect(toEpubExport({ id: 7, epub_export: null })).toBeNull();
    expect(toEpubExport({ id: 3, workflow_state: 'failed' })).toEqual({ id: 3, workflow_state: 'failed' });
    expect(toEpubExport({ id: 7, name: 'x' })).toBeNull();
  });
});
