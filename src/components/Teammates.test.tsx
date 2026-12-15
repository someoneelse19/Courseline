import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let members: { id: number; name: string; pronouns?: string }[] | undefined = [];
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 9 } }) }));
vi.mock('../hooks/useCanvasData', () => ({ useAssignmentTeammates: () => ({ data: members, refetch: vi.fn() }) }));
const { TeammatesCard } = await import('./Teammates');

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const show = (individually = false) => act(() => root.render(<MemoryRouter><TeammatesCard courseId={1} assignmentId={5} individually={individually} /></MemoryRouter>));

describe('TeammatesCard', () => {
  it('lists the others in the student’s group, each with a Message link', () => {
    members = [{ id: 9, name: 'Sam Student' }, { id: 5, name: 'Ana Pérez', pronouns: 'she/her' }];
    show();
    expect(host.textContent).toContain('the grade is for the whole group');
    expect(host.textContent).not.toContain('Sam Student');
    expect(host.querySelector('li')!.textContent).toContain('Ana Pérez(she/her)');
    expect(host.querySelector('a')!.getAttribute('href')).toBe('/messages/new?context_id=course_1&user_id=5');
  });

  it('says when each gets a grade of their own, and shows nothing for a group of one', () => {
    members = [{ id: 9, name: 'Sam' }, { id: 5, name: 'Ana' }];
    show(true);
    expect(host.textContent).toContain('a grade of your own');
    members = [{ id: 9, name: 'Sam' }];
    show();
    expect(host.innerHTML).toBe('');
  });
});
