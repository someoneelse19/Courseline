import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { blockText, localVoices, readingBlocks, speechChunks } from '../lib/reader';

const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

/** The computer's own voices (some browsers list them a moment later). Empty: it has none, or can't speak. */
export function useLocalVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => localVoices(synth()?.getVoices() ?? []));
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const load = () => setVoices(localVoices(s.getVoices()));
    load();
    s.addEventListener?.('voiceschanged', load);
    return () => s.removeEventListener?.('voiceschanged', load);
  }, []);
  return voices;
}

const MARK = 'reading-now';

/**
 * Reads what `box` shows aloud, block by block, marking the one being read (`reading-now`) and keeping it in view.
 * Changing the voice or the speed goes on from the same block. Stops when the screen closes.
 */
export function useReadAloud(box: RefObject<HTMLElement | null>, voice: SpeechSynthesisVoice | null, rate: number) {
  const [state, setState] = useState<'idle' | 'reading' | 'paused'>('idle');
  const at = useRef(0);
  const run = useRef(0); // each start has a number: what an older one still says is ignored

  const clear = () => box.current?.querySelectorAll(`.${MARK}`).forEach((el) => el.classList.remove(MARK));
  const halt = useCallback(() => {
    run.current++;
    synth()?.cancel();
  }, []);

  const start = useCallback(
    (from: number) => {
      const s = synth();
      if (!s || !voice || !box.current) return;
      halt();
      const mine = run.current;
      const blocks = readingBlocks(box.current);
      const readBlock = (i: number) => {
        if (run.current !== mine) return;
        clear();
        const el = blocks[i];
        if (!el) {
          at.current = 0;
          setState('idle');
          return;
        }
        at.current = i;
        const chunks = speechChunks(blockText(el, blocks));
        if (!chunks.length) return readBlock(i + 1);
        el.classList.add(MARK);
        el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
        chunks.forEach((text, n) => {
          const u = new SpeechSynthesisUtterance(text);
          u.voice = voice;
          u.lang = voice.lang;
          u.rate = rate;
          if (n === chunks.length - 1) u.onend = () => readBlock(i + 1);
          u.onerror = () => {
            if (run.current !== mine) return;
            halt();
            clear();
            setState('idle');
          };
          s.speak(u);
        });
      };
      setState('reading');
      readBlock(from);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `box` is a ref and `clear` only reads it
    [voice, rate, halt],
  );

  const stop = useCallback(() => {
    halt();
    clear();
    at.current = 0;
    setState('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [halt]);
  // Pausing stops the voice and remembers the block: the browser's own pause leaves some voices silent for good.
  const pause = useCallback(() => {
    halt();
    setState('paused');
  }, [halt]);

  const started = useRef(start);
  useEffect(() => {
    if (started.current === start) return;
    started.current = start;
    if (state === 'reading') start(at.current); // another voice or speed
  }, [start, state]);
  useEffect(() => halt, [halt]);

  return { state, play: () => start(state === 'paused' ? at.current : 0), pause, stop };
}
