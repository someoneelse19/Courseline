import { afterEach, describe, expect, it } from 'vitest';
import { es } from './es';
import { detectLanguage, getLocale, setLanguage, t, tc, tn } from './index';
import { pt } from './pt';

afterEach(() => {
  setLanguage('en');
  localStorage.removeItem('courseline.language');
});

describe('t()', () => {
  it('returns English unchanged and fills {placeholders}', () => {
    expect(t('Dashboard')).toBe('Dashboard');
    expect(t('{count} of {total} selected', { count: 2, total: 5 })).toBe('2 of 5 selected');
  });

  it('translates to Spanish, and falls back to English for unknown strings', () => {
    setLanguage('es');
    expect(t('Dashboard')).toBe('Panel');
    expect(t('{count} of {total} selected', { count: 2, total: 5 })).toBe('2 de 5 seleccionados');
    expect(t('Not in the dictionary')).toBe('Not in the dictionary');
  });

  it('leaves unknown placeholders alone', () => {
    expect(t('Hello {name}', {})).toBe('Hello {name}');
  });
});

describe('detectLanguage()', () => {
  it('prefers the saved choice over the browser language', () => {
    localStorage.setItem('courseline.language', 'es');
    expect(detectLanguage()).toBe('es');
  });

  it('ignores a saved value it does not know', () => {
    localStorage.setItem('courseline.language', 'fr');
    expect(detectLanguage()).toBe('en'); // jsdom's browser language is en-US
  });
});

describe.each([
  ['Spanish', es],
  ['Portuguese', pt],
])('%s dictionary', (_name, dictionary) => {
  it('keeps every {placeholder} of the English text', () => {
    const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [english, translated] of Object.entries(dictionary)) expect(holes(translated), english).toBe(holes(english));
  });

  it('translates exactly the same strings as the Spanish one', () => {
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(es).sort());
  });
});

describe('a value that ends in a period', () => {
  it('ends the sentence with one period, not two', () => {
    setLanguage('es');
    expect(t('This attempt ends {date}.', { date: 'mié, 7 oct, 5:00 p. m.' })).toBe('Este intento termina el mié, 7 oct, 5:00 p. m.');
    expect(t('This attempt ends {date}.', { date: 'viernes' })).toBe('Este intento termina el viernes.');
  });

  it('keeps an ellipsis, and a period inside the sentence', () => {
    expect(t('{name}...', { name: 'Etc.' })).toBe('Etc....');
    expect(t('Until {time}, then', { time: '5:00 p. m.' })).toBe('Until 5:00 p. m., then');
  });
});

describe('Portuguese', () => {
  it('translates, and uses the Brazilian locale for dates', () => {
    setLanguage('pt');
    expect(t('Dashboard')).toBe('Painel');
    expect(t('{count} of {total} selected', { count: 2, total: 5 })).toBe('2 de 5 selecionados');
    expect(getLocale()).toBe('pt-BR');
  });
});

describe('tc()', () => {
  it('has its own translation for each meaning of a word, and is plain English in English', () => {
    expect([t('Done'), tc('Done', 'button'), tc('View', 'noun')]).toEqual(['Done', 'Done', 'View']);
    setLanguage('es');
    expect([t('Done'), tc('Done', 'button'), tc('Done', 'requirement')]).toEqual(['Hechas', 'Listo', 'Hecho']);
    expect([t('View'), tc('View', 'noun')]).toEqual(['Ver', 'Vista']);
    expect([t('Missing'), tc('Missing', 'many'), t('Graded'), tc('Graded', 'many')]).toEqual(['Faltante', 'Faltantes', 'Calificada', 'Calificadas']);
    expect(tc('{done} of {total} done', 'assignments', { done: 2, total: 5 })).toBe('2 de 5 hechas');
    setLanguage('pt');
    expect([t('Done'), tc('Done', 'button'), tc('Done', 'requirement')]).toEqual(['Concluídas', 'Concluir', 'Concluído']);
    expect([t('View'), tc('View', 'noun')]).toEqual(['Ver', 'Visualização']);
  });

  it('falls back to t() for a meaning with no entry', () => {
    setLanguage('es');
    expect(tc('Done', 'nowhere')).toBe('Hechas');
  });
});

describe('tn()', () => {
  it('picks the singular for one and the plural otherwise, filling {n}', () => {
    expect(tn(1, '{n} response', '{n} responses')).toBe('1 response');
    expect(tn(0, '{n} response', '{n} responses')).toBe('0 responses');
    expect(tn(5, '{n} response', '{n} responses')).toBe('5 responses');
  });

  it('translates each form from its own entry', () => {
    setLanguage('es');
    expect(tn(1, '{n} response', '{n} responses')).toBe('1 respuesta');
    expect(tn(3, '{n} response', '{n} responses')).toBe('3 respuestas');
  });
});
