import { beforeEach, describe, expect, it } from 'vitest';
import { blockText, loadReader, localVoices, pickVoice, readingBlocks, saveReader, speechChunks } from './reader';

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice;
const box = (html: string) => Object.assign(document.createElement('div'), { innerHTML: html });

describe('voices', () => {
  const all = [voice('Online', 'es-ES', false), voice('Mónica', 'es-ES'), voice('Alex', 'en-US')];
  it('never offers one that sends the text elsewhere', () => {
    expect(localVoices(all).map((v) => v.name)).toEqual(['Alex', 'Mónica']);
  });
  it('starts with the one chosen, else the app’s language', () => {
    const local = localVoices(all);
    expect(pickVoice(local, 'Alex', 'es')?.name).toBe('Alex');
    expect(pickVoice(local, null, 'es-MX')?.name).toBe('Mónica');
    expect(pickVoice(local, 'Online', 'fr')?.name).toBe('Alex');
    expect(pickVoice([], null, 'es')).toBeNull();
  });
});

describe('what is read', () => {
  const read = (html: string) => {
    const blocks = readingBlocks(box(html));
    return blocks.map((b) => blockText(b, blocks));
  };
  it('goes block by block, each word once', () => {
    expect(read('<div><h2>Cells</h2><p>One <b>two</b></p></div><ul><li>Three<ul><li>Four</li></ul></li></ul>')).toEqual(['Cells', 'One two', 'Three', 'Four']);
    expect(read('just words')).toEqual(['just words']);
    expect(read('<p> </p>')).toEqual([]);
  });
  it('breaks long text at the ends of sentences', () => {
    expect(speechChunks('One. Two! Three?', 10)).toEqual(['One. Two!', 'Three?']);
    expect(speechChunks('No end mark')).toEqual(['No end mark']);
  });
});

describe('settings', () => {
  beforeEach(() => localStorage.clear());
  it('are kept, and bad ones ignored', () => {
    saveReader({ size: 175, spacing: 'wide', paper: 'cream', rate: 1.25, voice: 'Alex' });
    expect(loadReader()).toEqual({ size: 175, spacing: 'wide', paper: 'cream', rate: 1.25, voice: 'Alex' });
    localStorage.setItem('courseline.reader', '{"size":9999,"paper":"x","rate":50}');
    expect(loadReader()).toEqual({ size: 125, spacing: 'normal', paper: 'app', rate: 1, voice: null });
    localStorage.setItem('courseline.reader', '{oops');
    expect(loadReader().size).toBe(125);
  });
});
