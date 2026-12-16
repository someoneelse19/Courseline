// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EPortfolio, HelpLink } from '../../api/types';
import { CanvasLinks } from './CanvasLinks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let help: { data?: HelpLink[] | null; error?: Error };
let portfolios: EPortfolio[] | null | undefined;
vi.mock('../../hooks/useCanvasData', () => ({ useHelpLinks: () => help, useEPortfolios: () => ({ data: portfolios }) }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }) }));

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
const render = () => act(async () => root.render(<MemoryRouter><CanvasLinks /></MemoryRouter>));
const links = () => [...host.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);

describe('More in Canvas', () => {
  it("lists the school's help, asking a teacher in Courseline, and the QR code and ePortfolios", async () => {
    help = {
      data: [
        { text: 'Ask Your Instructor a Question', url: '#teacher_feedback' },
        { text: 'Report a Problem', url: '#create_ticket' },
        { text: 'Campus IT', subtext: 'Open 24/7', url: 'https://it.school.test' },
      ],
    };
    portfolios = [{ id: 1, user_id: 5, name: 'Lab work', workflow_state: 'active' }];
    await render();
    expect(links()).toEqual([
      ['Ask Your Instructor a Question', '/messages/new'],
      ['Campus IT', 'https://it.school.test'],
      ['QR code for the Canvas app', 'https://school.test/profile/qr_mobile_login'],
      ['ePortfolios', 'https://school.test/dashboard/eportfolios'],
    ]);
    expect(host.textContent).toContain('Open 24/7');
    expect(host.textContent).not.toContain('You have none yet');
  });

  it('links to Canvas for help it cannot read, and to ePortfolios even when there are none', async () => {
    help = { data: null };
    portfolios = [];
    await render();
    expect(links()).toEqual([
      ['Help in Canvas', 'https://school.test/'],
      ['QR code for the Canvas app', 'https://school.test/profile/qr_mobile_login'],
      ['ePortfolios', 'https://school.test/dashboard/eportfolios'],
    ]);
    expect(host.textContent).toContain('You have none yet.');
  });

  it('leaves ePortfolios out where the school has them off', async () => {
    help = { data: [] };
    portfolios = null;
    await render();
    expect(links().map(([text]) => text)).toEqual(['Help in Canvas', 'QR code for the Canvas app']);
  });
});
