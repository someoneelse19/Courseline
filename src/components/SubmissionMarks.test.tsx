import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const asked: boolean[] = [];
vi.mock('../hooks/useCanvasData', () => ({
  useCustomGradeStatuses: (_: number, enabled: boolean) => {
    asked.push(enabled);
    return { data: enabled ? [{ id: 3, name: 'Incomplete', color: '#cc0000' }] : [] };
  },
}));
const { SubmissionMarks, stickerEmoji } = await import('./SubmissionMarks');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  asked.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('SubmissionMarks', () => {
  it('shows nothing, and asks nothing, for a plain submission', () => {
    act(() => root.render(<SubmissionMarks courseId={1} sub={{}} />));
    expect(host.innerHTML).toBe('');
    expect(asked).toEqual([]);
  });

  it('shows a redo request, the school’s own status by name, and a sticker', () => {
    act(() => root.render(<SubmissionMarks courseId={1} sub={{ redo_request: true, custom_grade_status_id: 3, sticker: 'trophy' }} />));
    expect(host.querySelector('[role=status]')!.textContent).toContain('redo this');
    expect(host.textContent).toContain('Status: Incomplete');
    expect(host.textContent).toContain('🏆');
    expect(host.textContent).toContain('A sticker from your teacher: trophy');
  });

  it('says there is a status when its name is unknown', () => {
    act(() => root.render(<SubmissionMarks courseId={1} sub={{ custom_grade_status_id: 99 }} />));
    expect(host.textContent).toContain('a status of the school’s own');
  });

  it('turns Canvas’s sticker names into emoji', () => {
    expect(stickerEmoji('apple')).toBe('🍎');
    expect(stickerEmoji('panda7')).toBe('🐼');
    expect(stickerEmoji('something_new')).toBe('⭐');
  });
});
