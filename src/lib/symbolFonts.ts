// Symbol, Wingdings and Webdings keep pictures where other fonts keep letters, so without the font (and in browsers that
// will not use it for text) a bullet comes out as a letter or an empty box. These are the ordinary Unicode characters for
// the ones documents really use. Office writes them either as the plain letter or moved up to U+F000.

const WINGDINGS: Record<number, string> = {
  0x21: '✏', 0x22: '✂', 0x28: '☎', 0x2a: '✉', 0x36: '⌛', 0x41: '✌', 0x43: '👍', 0x44: '👎', 0x45: '☜', 0x46: '☞', 0x47: '☝', 0x48: '☟', 0x4a: '☺', 0x4c: '☹',
  0x51: '✈', 0x52: '☼', 0x53: '💧', 0x54: '❄', 0x58: '✠', 0x59: '✡', 0x5a: '☪', 0x6c: '●', 0x6d: '❍', 0x6e: '■', 0x6f: '□', 0x70: '❐', 0x71: '❑', 0x72: '❒', 0x73: '⬧', 0x74: '⧫', 0x75: '◆',
  0x76: '❖', 0x77: '⬥', 0x78: '⌧', 0x7b: '❀', 0x80: '⓪', 0x8b: '⓿', 0x9e: '·', 0x9f: '•', 0xa0: '▪', 0xa1: '○', 0xa4: '◉', 0xa5: '◎', 0xa7: '▪', 0xa8: '◻', 0xaa: '✦', 0xab: '★', 0xac: '✶', 0xad: '✴', 0xae: '✹', 0xaf: '✵',
  0xd5: '⌫', 0xd6: '⌦', 0xd8: '➢', 0xdc: '➲', 0xdf: '←', 0xe0: '→', 0xe1: '↑', 0xe2: '↓', 0xe8: '➔', 0xef: '⇦', 0xf0: '⇨', 0xf1: '⇧', 0xf2: '⇩', 0xf3: '⬄', 0xf4: '⇳', 0xfb: '✗', 0xfc: '✓', 0xfd: '☒', 0xfe: '☑',
};
for (let i = 0; i < 10; i++) WINGDINGS[0x81 + i] = String.fromCodePoint(0x2460 + i); // ① … ⑩
for (let i = 0; i < 10; i++) WINGDINGS[0x8c + i] = String.fromCodePoint(0x2776 + i); // ❶ … ❿

const WINGDINGS2: Record<number, string> = { 0x4f: '✗', 0x50: '✓', 0x51: '☒', 0x52: '☑', 0x95: '▪', 0x96: '•', 0x97: '●', 0x98: '⬤', 0xa0: '▪', 0xa1: '■', 0xa2: '■', 0xa3: '□' };
const WINGDINGS3: Record<number, string> = { 0x22: '→', 0x7d: '▶', 0x84: '◀', 0x70: '▲', 0x71: '▼', 0x75: '▶', 0x74: '◀' };
const WEBDINGS: Record<number, string> = { 0x33: '◀', 0x34: '▶', 0x35: '▲', 0x36: '▼', 0x3c: '■', 0x3d: '•', 0x61: '✓', 0x63: '□', 0x67: '■', 0x6e: '●', 0x72: '✖' };

const SYMBOL: Record<number, string> = {
  0x22: '∀', 0x24: '∃', 0x27: '∋', 0x2a: '∗', 0x2d: '−', 0x40: '≅', 0x5c: '∴', 0x5e: '⊥', 0x7e: '∼', 0xa0: '€', 0xa1: 'ϒ', 0xa2: '′', 0xa3: '≤', 0xa4: '⁄', 0xa5: '∞', 0xa6: 'ƒ', 0xa7: '♣', 0xa8: '♦', 0xa9: '♥', 0xaa: '♠', 0xab: '↔', 0xac: '←',
  0xad: '↑', 0xae: '→', 0xaf: '↓', 0xb0: '°', 0xb1: '±', 0xb2: '″', 0xb3: '≥', 0xb4: '×', 0xb5: '∝', 0xb6: '∂', 0xb7: '•', 0xb8: '÷', 0xb9: '≠', 0xba: '≡', 0xbb: '≈', 0xbc: '…', 0xc0: 'ℵ', 0xc1: 'ℑ', 0xc2: 'ℜ', 0xc3: '℘', 0xc4: '⊗', 0xc5: '⊕',
  0xc6: '∅', 0xc7: '∩', 0xc8: '∪', 0xc9: '⊃', 0xca: '⊇', 0xcb: '⊄', 0xcc: '⊂', 0xcd: '⊆', 0xce: '∈', 0xcf: '∉', 0xd0: '∠', 0xd1: '∇', 0xd2: '®', 0xd3: '©', 0xd4: '™', 0xd5: '∏', 0xd6: '√', 0xd7: '⋅', 0xd8: '¬', 0xd9: '∧', 0xda: '∨', 0xdb: '⇔',
  0xdc: '⇐', 0xdd: '⇑', 0xde: '⇒', 0xdf: '⇓', 0xe0: '◊', 0xe1: '⟨', 0xe5: '∑', 0xf1: '⟩', 0xf2: '∫',
};
'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'.split('').forEach((c, i) => (SYMBOL[0x41 + i] = c));
'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'.split('').forEach((c, i) => (SYMBOL[0x61 + i] = c));

function tableFor(font: string): Record<number, string> | null {
  const name = font.replace(/["']/g, '').split(',')[0].trim().toLowerCase();
  if (name === 'symbol') return SYMBOL;
  if (name === 'wingdings') return WINGDINGS;
  if (name === 'wingdings 2') return WINGDINGS2;
  if (name === 'wingdings 3') return WINGDINGS3;
  if (name === 'webdings') return WEBDINGS;
  return null;
}

export const isSymbolFont = (font: string | undefined): boolean => !!font && tableFor(font) !== null;

const isPrivate = (code: number) => code >= 0xf000 && code <= 0xf0ff;

/**
 * Text set in a symbol font as ordinary characters. Characters with no known match stay as they are when they are plain,
 * and become "•" when they are in the private area (nothing but the font itself could draw them).
 * In other fonts only the private characters Office uses for its own bullets are changed.
 */
export function symbolText(text: string, font: string | undefined): string {
  const table = (font && tableFor(font)) || null;
  return Array.from(text, (ch) => {
    const code = ch.codePointAt(0)!;
    if (isPrivate(code)) return (table ?? SYMBOL)[code - 0xf000] ?? (table ? '•' : ch);
    return table?.[code] ?? ch;
  }).join('');
}
