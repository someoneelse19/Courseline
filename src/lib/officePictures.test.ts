import { describe, expect, it } from 'vitest';
import { emfToSvg, isEmf } from './emf';
import { symbolText } from './symbolFonts';
import { decodeTiff } from './tiff';

/** A 100 x 50 EMF with a red triangle. */
function emf(): Uint8Array {
  const b = new Uint8Array(108 + 24 + 12 + 40 + 20);
  const v = new DataView(b.buffer);
  const u = (o: number, ...n: number[]) => n.forEach((x, i) => v.setUint32(o + i * 4, x, true));
  u(0, 1, 108, 0, 0, 100, 50, 0, 0, 10000, 5000, 0x464d4520); // bounds, frame (0.01 mm), " EMF"
  u(72, 100, 50, 100, 50); // 100 x 50 pixels on 100 x 50 mm
  u(108, 39, 24, 1, 0, 0x0000ff, 0); // brush 1: red (0x00bbggrr)
  u(132, 37, 12, 1); // select it
  u(144, 86, 40, 0, 0, 0, 0, 3); // POLYGON16, three points
  [10, 10, 90, 10, 50, 40].forEach((n, i) => v.setInt16(144 + 28 + i * 2, n, true));
  u(184, 14, 20, 0, 0, 20);
  return b;
}

describe('emfToSvg', () => {
  it('draws a polygon in its brush color, in the size the file frames', () => {
    const svg = emfToSvg(emf())!;
    expect(svg).toContain('viewBox="0 0 100 50"');
    expect(svg).toContain('d="M10 10L90 10L50 40Z"');
    expect(svg).toContain('fill="#ff0000"');
  });

  it('refuses what is not an EMF, and a file cut short does not throw', () => {
    expect(isEmf(new Uint8Array(200))).toBe(false);
    expect(emfToSvg(new Uint8Array(10))).toBeNull();
    expect(emfToSvg(emf().slice(0, 150))).toBeNull(); // nothing was drawn
  });
});

function tiff(compression: number, pixels: number[]): Uint8Array {
  const tags: [number, number, number, number][] = [
    [256, 3, 1, 2], [257, 3, 1, 1], [258, 3, 1, 8], [259, 3, 1, compression], [262, 3, 1, 2], [273, 4, 1, 200], [277, 3, 1, 3], [278, 3, 1, 1], [279, 4, 1, pixels.length],
  ];
  const b = new Uint8Array(200 + pixels.length);
  const v = new DataView(b.buffer);
  b.set([0x4d, 0x4d, 0, 42]);
  v.setUint32(4, 8);
  v.setUint16(8, tags.length);
  tags.forEach(([tag, type, count, value], i) => {
    const o = 10 + i * 12;
    v.setUint16(o, tag);
    v.setUint16(o + 2, type);
    v.setUint32(o + 4, count);
    if (type === 3) v.setUint16(o + 8, value);
    else v.setUint32(o + 8, value);
  });
  b.set(pixels, 200);
  return b;
}

describe('decodeTiff', () => {
  const colors = [255, 0, 0, 255, 0, 0, 255, 255]; // red, blue with alpha
  it('reads plain and PackBits RGB pictures', async () => {
    expect(Array.from((await decodeTiff(tiff(1, [255, 0, 0, 0, 0, 255])))!.data)).toEqual([...colors.slice(0, 4), 0, 0, 255, 255]);
    expect(Array.from((await decodeTiff(tiff(32773, [5, 255, 0, 0, 0, 0, 255])))!.data)).toEqual([...colors.slice(0, 4), 0, 0, 255, 255]);
  });

  it('reads LZW', async () => {
    // Codes of nine bits: clear, 255, 0, 258 ("255 0" again would not fit), so each value on its own, then the end.
    const codes = [256, 255, 0, 0, 0, 0, 255, 257];
    const bits = codes.map((c) => c.toString(2).padStart(9, '0')).join('').padEnd(72, '0');
    const bytes = bits.match(/.{8}/g)!.map((x) => parseInt(x, 2));
    expect(Array.from((await decodeTiff(tiff(5, bytes)))!.data)).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
  });

  it('gives up on kinds it does not know', async () => {
    expect(await decodeTiff(tiff(7, [1, 2, 3]))).toBeNull(); // JPEG inside
    expect(await decodeTiff(new Uint8Array(20))).toBeNull();
  });
});

describe('symbolText', () => {
  it('turns symbol-font characters into ordinary ones', () => {
    expect(symbolText('', 'Symbol')).toBe('•');
    expect(symbolText('', 'Wingdings')).toBe('▪');
    expect(symbolText('ü', 'Wingdings')).toBe('✓');
    expect(symbolText('a', 'Symbol')).toBe('α');
  });
  it('leaves other fonts alone, except for a stray bullet', () => {
    expect(symbolText('o', 'Courier New')).toBe('o');
    expect(symbolText('', undefined)).toBe('•');
  });
});
