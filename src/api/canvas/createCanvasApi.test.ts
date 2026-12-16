// What createCanvasApi itself does across topics: the course list, and how writes are sent. Each topic's endpoints
// are tested in its own file (account, assignmentExtras, calendar, coursesGroups, discussions, messages, modules, people).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json } from '../../test/fakeFetch';
import { createCanvasApi } from './createCanvasApi';

afterEach(() => vi.unstubAllGlobals());

const api = () => createCanvasApi({ baseUrl: 'https://school.test', token: 'T' });

describe('getCourses', () => {
  it('drops date-restricted stubs that come back without a name', async () => {
    installFetch(({ url }) => (url.pathname === '/api/v1/courses' ? json([{ id: 1, name: 'Bio' }, { id: 3, access_restricted_by_date: true }, { id: 4 }]) : undefined));
    expect((await api().getCourses()).map((c) => c.id)).toEqual([1]);
  });
});

describe('writes', () => {
  it('marks a module item as read', async () => {
    const { calls } = installFetch(() => json({}));
    await api().markModuleItemRead(1, 2, 3);
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/modules/2/items/3/mark_read');
  });

  it('posts a text submission as nested JSON', async () => {
    const { calls } = installFetch(() => json({ workflow_state: 'submitted' }));
    await api().submitAssignment(1, 2, { submission_type: 'online_text_entry', body: 'my answer' });
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/assignments/2/submissions');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ submission: { submission_type: 'online_text_entry', body: 'my answer' } });
  });

  it('posts a comment with the real user id', async () => {
    const { calls } = installFetch(() => json({}));
    await api().postSubmissionComment(1, 2, 99, 'hello');
    expect(calls[0].init?.method).toBe('PUT');
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/assignments/2/submissions/99');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ comment: { text_comment: 'hello' } });
  });

  it('uploads a submission file through the slot endpoint for that assignment', async () => {
    const { calls } = installFetch(
      ({ url }) => (url.pathname.endsWith('/submissions/self/files') ? json({ upload_url: 'https://storage.test/u', upload_params: {} }) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 5 }, { status: 201 }) : undefined),
    );
    expect(await api().uploadSubmissionFile(1, 2, new File(['x'], 'a.txt'))).toMatchObject({ id: 5 });
    expect(calls[0].url.pathname).toBe('/api/v1/courses/1/assignments/2/submissions/self/files');
  });
});
