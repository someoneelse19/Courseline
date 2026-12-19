import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReaderButton } from './Reader';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('./HtmlContent', () => ({ HtmlContent: ({ html }: { html: string }) => <div className="canvas-html" dangerouslySetInnerHTML={{ __html: html }} /> }));

class Utterance {
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  voice: unknown;
  rate = 1;
  constructor(public text: string) {}
}
let spoken: Utterance[];
let voices: object[];
const cancel = vi.fn();
let host: HTMLElement;
let root: ReturnType<typeof createRoot>;

beforeEach(async () => {
  localStorage.clear();
  spoken = [];
  voices = [{ name: 'Alex', lang: 'en-US', localService: true, voiceURI: 'a' }, { name: 'Cloud', lang: 'en-US', localService: false, voiceURI: 'c' }];
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: (u: Utterance) => spoken.push(u), cancel });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const open = async () => {
  await act(async () => root.render(<ReaderButton title="Cells" html="<p>One.</p><p>Two.</p>" />));
  await click('Reading view');
};
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text || b.getAttribute('aria-label') === text)!;
const click = (text: string) => act(async () => button(text).click());
const marked = () => host.querySelector('.reading-now')?.textContent;

describe('Reader', () => {
  it('reads block by block with a voice on this computer, marking where it is', async () => {
    await open();
    expect([...host.querySelectorAll('select[aria-label=Voice] option')].map((o) => o.textContent)).toEqual(['Alex (en-US)']);
    await click('Read aloud');
    expect(spoken.map((u) => u.text)).toEqual(['One.']);
    expect(marked()).toBe('One.');
    await act(async () => spoken[0].onend!());
    expect(marked()).toBe('Two.');
    await click('Pause');
    await act(async () => spoken[1].onend!()); // what the stopped voice still says does nothing
    expect(spoken).toHaveLength(2);
    await click('Go on');
    expect(spoken[2].text).toBe('Two.');
    await act(async () => spoken[2].onend!());
    expect(marked()).toBeUndefined();
    expect(button('Read aloud')).toBeDefined();
  });

  it('goes on from the same place at another speed', async () => {
    await open();
    await click('Read aloud');
    await act(async () => spoken[0].onend!());
    const speed = host.querySelector<HTMLSelectElement>('select[aria-label=Speed]')!;
    await act(async () => {
      speed.value = '1.5';
      speed.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(spoken.at(-1)).toMatchObject({ text: 'Two.', rate: 1.5 });
  });

  it('does not read aloud with only online voices, and says what to do', async () => {
    voices = [voices[1]];
    await open();
    expect(button('Read aloud')).toBeUndefined();
    expect(host.textContent).toContain('install a voice');
  });

  it('remembers the text size, and is silent once closed', async () => {
    await open();
    await click('Larger text');
    expect(host.querySelector<HTMLElement>('.reader')!.style.fontSize).toBe('150%');
    cancel.mockClear();
    await click('Close');
    expect(cancel).toHaveBeenCalled();
    await click('Reading view');
    expect(host.querySelector<HTMLElement>('.reader')!.style.fontSize).toBe('150%');
  });

  it('is not offered without text', async () => {
    await act(async () => root.render(<ReaderButton title="Cells" html="" />));
    expect(host.textContent).toBe('');
  });
});
