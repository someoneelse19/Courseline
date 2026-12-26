import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueryResult } from '../hooks/useQuery';
import type { Assignment, PeerReviewTask, Submission, SubmissionComment } from '../api/types';
import { FeedbackCard, PeerReviewsCard, SubmissionCard, SubmissionView } from './AssignmentFeedback';
import { choose, dropdown, optionsOf } from '../test/select';
import { pressShiftEnter } from '../test/keys';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openFile = vi.fn();
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile }) }));
const api = { uploadSubmissionCommentFile: vi.fn(), postSubmissionComment: vi.fn() };
const peerTasks: { list?: PeerReviewTask[] } = {};
vi.mock('../hooks/useCanvasData', () => ({
  usePeerReviewTasks: () => ({ data: peerTasks.list, error: undefined, loading: false, refetch: vi.fn() }),
  useCustomGradeStatuses: () => ({ data: [], error: undefined, loading: false, refetch: vi.fn() }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', user: { id: 9 } }), useApi: () => api }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  openFile.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const sub = (o: Partial<Submission>): Submission =>
  ({ id: 1, assignment_id: 5, user_id: 9, workflow_state: 'submitted', submitted_at: '2026-11-01T10:00:00Z', attempt: 1, ...o }) as Submission;
const render = (s: Submission) => act(async () => root.render(<MemoryRouter><SubmissionView sub={s} points={10} /></MemoryRouter>));
const dialog = () => document.querySelector('[role=dialog]');

describe('SubmissionView', () => {
  it('says an automatic zero was not submitted, instead of "Submitted No due date"', async () => {
    await render(sub({ workflow_state: 'graded', score: 0, grade: '0', missing: true, submitted_at: null, attempt: null }));
    expect(host.textContent).toContain('Not submitted (marked missing)');
    expect(host.textContent).not.toContain('No due date');
    expect(host.textContent).not.toContain('Submitted');
  });

  it('says work graded with nothing handed in (on paper) was graded without a submission', async () => {
    await render(sub({ workflow_state: 'graded', score: 8, grade: '8', submitted_at: null, attempt: null }));
    expect(host.textContent).toContain('Graded without a submission');
  });

  it('rounds a New Quiz score and offers its answers in a new tab instead of the raw address', async () => {
    await render(sub({ score: 7.1999999999999975, grade: '7.1999999999999975', workflow_state: 'graded', submission_type: 'basic_lti_launch', url: 'https://school.test/courses/1/external_tools/retrieve?assignment_id=5' }));
    expect(host.textContent).toContain('7.2');
    expect(host.textContent).not.toContain('7.19999');
    expect(host.textContent).not.toContain('external_tools/retrieve');
    expect(host.textContent).toContain('Your answers');
  });

  it('shows files as cards (kind icon, name, size) that open in the viewer', async () => {
    await render(sub({ attachments: [{ id: 3, display_name: 'essay.pdf', url: 'https://files.test/essay.pdf?verifier=x', size: 2048 }] }));
    const card = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('essay.pdf'))!;
    expect(card.querySelector('svg')).not.toBeNull(); // the kind icon
    expect(card.textContent).toContain('2 KB');
    await act(async () => void card.click());
    expect(openFile).toHaveBeenCalledWith('https://files.test/essay.pdf?verifier=x', 'essay.pdf', undefined);
  });

  it('opens a long text submission whole in an overlay instead of another page', async () => {
    const long = `<p>${'word '.repeat(100)}THE END</p>`;
    await render(sub({ body: long }));
    expect(host.textContent).not.toContain('THE END'); // cut short in the card
    expect(host.querySelector('a[href$="/submission"]')).toBeNull();
    await act(async () => void [...host.querySelectorAll('button')].find((b) => b.textContent === '...view full submission')!.click());
    expect(dialog()?.textContent).toContain('THE END');
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(dialog()).toBeNull();
  });

  it('links each previewable file to its feedback annotations in Canvas, and shows a late penalty', async () => {
    await render(sub({ late: true, points_deducted: 1.5, attachments: [{ id: 3, display_name: 'essay.pdf', url: 'https://files.test/e.pdf', preview_url: '/api/v1/canvadoc_session?blob=x' }] }));
    const link = [...host.querySelectorAll('a')].find((a) => a.textContent?.includes('feedback annotations'))!;
    expect(link.getAttribute('href')).toBe('https://school.test/api/v1/canvadoc_session?blob=x');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(host.textContent).toContain('Late penalty: −1.5 pts');
  });
});

describe('SubmissionCard attempt switcher', () => {
  const assignment = { id: 5, name: 'Essay', points_possible: 10, score_statistics: { min: 1, max: 10, mean: 6, median: 6 } } as unknown as Assignment;
  const latest = sub({ attempt: 2, score: 9, workflow_state: 'graded', body: '<p>second draft</p>' });
  const history = [
    { attempt: 1, score: 5, submitted_at: '2026-10-01T10:00:00Z', body: '<p>first draft</p>', workflow_state: 'graded' },
    { attempt: 2, score: 9, submitted_at: '2026-11-01T10:00:00Z', body: '<p>second draft</p>', workflow_state: 'graded' },
  ];
  const renderCard = (h: typeof history) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <SubmissionCard assignment={assignment} submission={{ data: latest, loading: false, error: undefined, refetch: () => {} }} sub={latest} history={h}>
            <p>quiz results</p>
          </SubmissionCard>
        </MemoryRouter>,
      ),
    );

  it('shows the latest attempt first and an earlier one when picked, without the latest-only extras', async () => {
    await renderCard(history);
    const select = dropdown('Attempt')!;
    const attempts = await optionsOf(select);
    expect(attempts).toEqual([expect.stringContaining('Attempt 2 (latest)'), expect.stringContaining('Attempt 1')]);
    expect(host.textContent).toContain('second draft');
    expect(host.textContent).toContain('quiz results');
    expect(select.textContent).toBe('Attempt 2'); // the rest only in the list
    await choose(select, attempts[1]!);
    expect(host.textContent).toContain('first draft');
    expect(host.textContent).toContain('An earlier attempt');
    expect(host.textContent).not.toContain('second draft');
    expect(host.textContent).not.toContain('quiz results');
    expect(host.textContent).toContain('attempt 1');
  });

  it('has no switcher with a single attempt', async () => {
    await renderCard(history.slice(1));
    expect(dropdown()).toBeNull();
  });
});

describe('FeedbackCard', () => {
  /** The full submission, loaded, with these comments. */
  const loaded = (submission_comments: SubmissionComment[], refetch = vi.fn()) => {
    const sub = { id: 1, submission_comments } as unknown as Submission;
    return { sub, submission: { data: sub, loading: false, error: undefined, refetch } as unknown as QueryResult<Submission> };
  };
  const renderFeedback = (comments: SubmissionComment[], onSent = vi.fn()) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <FeedbackCard courseId={1} assignmentId={5} {...loaded(comments, onSent)} newCommentIds={new Set()} readOnly={false} />
        </MemoryRouter>,
      ),
    );

  it('links a media comment to Canvas (its own address, else the submission there) and shows comment files', async () => {
    await renderFeedback([
      { id: 1, author_name: 'Ms. R', comment: 'This is a media comment.', created_at: '2026-11-02T10:00:00Z', media_comment: { media_id: 'm1', media_type: 'video', url: '/users/2/media_download?entryId=m1&redirect=1' } },
      { id: 2, author_name: 'Ms. R', comment: 'Listen', created_at: '2026-11-02T10:00:00Z', media_comment: { media_id: 'm2', media_type: 'audio' }, attachments: [{ id: 4, display_name: 'notes.pdf', url: 'https://files.test/n.pdf' }] },
    ]);
    const links = [...host.querySelectorAll('a')].filter((a) => a.textContent?.includes('Open the recording in Canvas'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://school.test/users/2/media_download?entryId=m1&redirect=1',
      'https://school.test/courses/1/assignments/5/submissions/9',
    ]);
    expect(host.textContent).toContain('notes.pdf');
  });

  it('plays a recorded comment here when asked, and says when it cannot', async () => {
    await renderFeedback([
      { id: 1, author_name: 'Ms. R', comment: '', created_at: '2026-11-02T10:00:00Z', media_comment: { media_id: 'm1', media_type: 'video', url: '/users/2/media_download?entryId=m1&redirect=1' } },
      { id: 2, author_name: 'Ms. R', comment: '', created_at: '2026-11-02T10:00:00Z', media_comment: { media_id: 'm2', media_type: 'audio' } },
    ]);
    // The second has no address of its own: only the link to the submission in Canvas.
    expect([...host.querySelectorAll('button')].filter((b) => b.textContent?.startsWith('Play')).map((b) => b.textContent)).toEqual(['Play the video']);
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Play the video')!.click());
    const video = host.querySelector('video')!;
    expect(video.getAttribute('src')).toBe('https://school.test/users/2/media_download?entryId=m1&redirect=1');
    await act(async () => video.dispatchEvent(new Event('error')));
    expect(host.querySelector('video')).toBeNull();
    expect(host.textContent).toContain('It cannot play here; open it in Canvas.');
  });

  it('uploads the one attached file, then posts the reply with its id', async () => {
    api.uploadSubmissionCommentFile.mockReset().mockResolvedValue({ id: 77 });
    api.postSubmissionComment.mockReset().mockResolvedValue({});
    const onSent = vi.fn();
    await renderFeedback([], onSent);
    const input = host.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['x'], 'draft.pdf', { type: 'application/pdf' });
    await act(async () => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('draft.pdf');
    const reply = [...host.querySelectorAll('button')].find((b) => b.title === 'Send (Shift+Enter)')!;
    expect(reply.disabled).toBe(false); // a file alone can be sent
    await act(async () => void host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(api.uploadSubmissionCommentFile).toHaveBeenCalledWith(1, 5, 9, file);
    expect(api.postSubmissionComment).toHaveBeenCalledWith(1, 5, 9, '', [77], { group: false });
    expect(onSent).toHaveBeenCalled();
    expect(host.textContent).not.toContain('draft.pdf');
  });

  it('sends on Shift+Enter, once, and not without a word or a file', async () => {
    let answer = (_: unknown) => {};
    api.postSubmissionComment.mockReset().mockReturnValue(new Promise((done) => (answer = done)));
    await renderFeedback([]);
    const area = host.querySelector('textarea')!;
    const enter = () => act(async () => void pressShiftEnter(area));
    const sendButton = [...host.querySelectorAll('button')].find((b) => b.title === 'Send (Shift+Enter)')!;
    expect(sendButton.disabled).toBe(true);
    await enter();
    expect(api.postSubmissionComment).not.toHaveBeenCalled();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'Thank you');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await enter();
    await enter();
    expect(api.postSubmissionComment).toHaveBeenCalledOnce();
    await act(async () => answer({}));
    expect(area.value).toBe('');
  });

  it('sends a reply on a group assignment to the whole group unless it is graded per student or unticked', async () => {
    api.postSubmissionComment.mockReset().mockResolvedValue({});
    const send = async (individually: boolean, untick = false) => {
      await act(async () =>
        root.render(
          <MemoryRouter>
            <FeedbackCard key={String(individually) + untick} courseId={1} assignmentId={5} {...loaded([])} newCommentIds={new Set()} readOnly={false} groupAssignment={{ individually }} />
          </MemoryRouter>,
        ),
      );
      const box = [...host.querySelectorAll('label')].find((l) => l.textContent === 'Send to the whole group')!.querySelector('input')!;
      expect(box.checked).toBe(!individually);
      if (untick) await act(async () => box.click());
      const area = host.querySelector('textarea')!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'Done my part');
        area.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => void host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    };
    await send(false);
    expect(api.postSubmissionComment).toHaveBeenLastCalledWith(1, 5, 9, 'Done my part', [], { group: true });
    await send(false, true);
    expect(api.postSubmissionComment).toHaveBeenLastCalledWith(1, 5, 9, 'Done my part', [], { group: false });
    await send(true);
    expect(api.postSubmissionComment).toHaveBeenLastCalledWith(1, 5, 9, 'Done my part', [], { group: false });
  });

  it('keeps the reply and the file when the upload fails', async () => {
    api.uploadSubmissionCommentFile.mockReset().mockRejectedValue(new Error('Upload refused'));
    api.postSubmissionComment.mockReset();
    await renderFeedback([]);
    const input = host.querySelector('input[type=file]') as HTMLInputElement;
    await act(async () => {
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'draft.pdf')], configurable: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => void host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(api.postSubmissionComment).not.toHaveBeenCalled();
    expect(host.textContent).toContain('draft.pdf');
  });
});

describe('SubmissionView similarity', () => {
  it('shows each file\'s similarity score, status and report link', async () => {
    await render(
      sub({
        attachments: [{ id: 3, display_name: 'essay.pdf', url: 'https://files.test/e.pdf' }, { id: 4, display_name: 'refs.docx', url: 'https://files.test/r.docx' }],
        turnitin_data: { attachment_3: { similarity_score: 18, state: 'acceptable', status: 'scored', report_url: '/courses/1/assignments/5/submissions/9/turnitin/attachment_3' }, attachment_4: { status: 'pending' } },
      }),
    );
    const list = host.querySelector('ul[aria-label=Similarity]')!;
    expect(list.textContent).toContain('Similarity 18%');
    expect(list.textContent).toContain('essay.pdf');
    expect(list.textContent).toContain('Similarity check pending');
    const link = [...list.querySelectorAll('a')].find((a) => a.textContent?.includes('Similarity report'))!;
    expect(link.getAttribute('href')).toBe('https://school.test/courses/1/assignments/5/submissions/9/turnitin/attachment_3');
    expect(list.querySelectorAll('a')).toHaveLength(1);
  });

  it('shows nothing without plagiarism data', async () => {
    await render(sub({ body: '<p>hi</p>' }));
    expect(host.querySelector('ul[aria-label=Similarity]')).toBeNull();
  });
});

describe('PeerReviewsCard', () => {
  it("opens each review with something to review on Courseline's review page, and keeps a Canvas link", async () => {
    peerTasks.list = [
      { id: '11', workflowState: 'assigned', available: true, userId: 7, userName: 'Ana' },
      { id: '12', workflowState: 'completed', available: true, anonymousId: 'xY' },
      { id: '13', workflowState: 'assigned', available: false, userId: 8, userName: 'Ben' },
    ];
    const a = { id: 5, course_id: 1, name: 'Essay', html_url: 'https://school.test/courses/1/assignments/5', peer_reviews: true } as Assignment;
    await act(async () => root.render(<MemoryRouter><PeerReviewsCard courseId={1} assignment={a} /></MemoryRouter>));
    const here = [...host.querySelectorAll('a')].filter((x) => x.getAttribute('href')?.startsWith('/courses/'));
    expect(here.map((x) => [x.textContent, x.getAttribute('href')])).toEqual([
      ['Review Ana', '/courses/1/assignments/5/peer-reviews/user-7'],
      ['Anonymous classmate', '/courses/1/assignments/5/peer-reviews/anonymous-xY'],
    ]);
    expect(host.textContent).toContain('Ben'); // waiting for their work: nothing to open yet
    expect(host.querySelectorAll('a[href^="https://school.test/"]')).toHaveLength(3);
  });
});
