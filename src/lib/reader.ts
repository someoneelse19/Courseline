// The reading view (components/Reader.tsx): how it looks, kept in this browser, and reading aloud with the voices
// installed on the computer.

const KEY = 'courseline.reader';

export const READER_SIZES = [100, 125, 150, 175, 200] as const;
export type ReaderSpacing = 'normal' | 'wide';
export type ReaderPaper = 'app' | 'white' | 'cream';

export interface ReaderSettings {
  /** Percent. */
  size: number;
  spacing: ReaderSpacing;
  paper: ReaderPaper;
  /** How fast it reads aloud: 1 is the voice's own speed. */
  rate: number;
  /** The voice chosen, by its name. */
  voice: string | null;
}

export const READER_RATES = [0.75, 1, 1.25, 1.5] as const;
const DEFAULTS: ReaderSettings = { size: 125, spacing: 'normal', paper: 'app', rate: 1, voice: null };

export function loadReader(): ReaderSettings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ReaderSettings> | null;
    return {
      size: READER_SIZES.find((x) => x === s?.size) ?? DEFAULTS.size,
      spacing: s?.spacing === 'wide' ? 'wide' : 'normal',
      paper: s?.paper === 'white' || s?.paper === 'cream' ? s.paper : 'app',
      rate: READER_RATES.find((x) => x === s?.rate) ?? DEFAULTS.rate,
      voice: typeof s?.voice === 'string' ? s.voice : null,
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveReader(s: ReaderSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore: still applied for this visit */
  }
}

/**
 * The voices that speak on this computer. The others (`localService: false`) send the text to the browser's maker to be
 * spoken there: a course's content stays here, so those are never used.
 */
export const localVoices = (voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice[] =>
  voices.filter((v) => v.localService).sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));

/** The voice to start with: the one chosen before, else one for `lang`, else any. */
export function pickVoice(voices: readonly SpeechSynthesisVoice[], chosen: string | null, lang: string): SpeechSynthesisVoice | null {
  const base = lang.split('-')[0];
  return voices.find((v) => v.name === chosen) ?? voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.split(/[-_]/)[0] === base) ?? voices.find((v) => v.default) ?? voices[0] ?? null;
}

const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, figcaption, dt, dd, div';

/** The pieces of a text to read one after another, in order: each block with words of its own (not those that only hold other blocks). */
export function readingBlocks(root: Element): HTMLElement[] {
  const blocks = [...root.querySelectorAll<HTMLElement>(BLOCKS)].filter((el) => !el.closest('[aria-hidden="true"], .katex-html') && el.textContent?.trim());
  const own = blocks.filter((el) => !el.querySelector(BLOCKS) || [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()));
  return own.length ? own : root.textContent?.trim() ? [root as HTMLElement] : [];
}

/** What to say for a block: its words, without those of the blocks inside it that are read on their own. */
export function blockText(el: HTMLElement, blocks: readonly HTMLElement[]): string {
  const inside = blocks.filter((b) => b !== el && el.contains(b));
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let text = '';
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!inside.some((b) => b.contains(node))) text += node.textContent;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** Long text in pieces at the ends of sentences: some browsers stop in the middle of a long one. */
export function speechChunks(text: string, max = 220): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/[^.!?…]+[.!?…]*\s*/g) ?? [text]) {
    const last = out.at(-1);
    if (last !== undefined && last.length + sentence.length <= max) out[out.length - 1] = last + sentence;
    else out.push(sentence);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}
