// TIFF pictures (Macs paste these into slides). Only Safari shows them, so the first image is decoded here: whole-number
// gray, palette and RGB pictures, with or without transparency, stored plain or with the usual lossless compressions.

export interface Pixels {
  width: number;
  height: number;
  /** Red, green, blue and alpha, one byte each. */
  data: Uint8ClampedArray<ArrayBuffer>;
}

const MAX_PIXELS = 40_000_000;

export const isTiff = (b: Uint8Array) => b.length > 8 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 42 && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 42));

function unpackBits(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let o = 0;
  for (let i = 0; i < src.length && o < size; ) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) {
      for (let k = 0; k <= n && o < size; k++) out[o++] = src[i++];
    } else if (n !== -128) {
      const value = src[i++];
      for (let k = 0; k <= -n && o < size; k++) out[o++] = value;
    }
  }
  return out;
}

function unpackLzw(src: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size);
  // Each code is a run already written: where it starts in `out` and how long it is (single bytes are not stored).
  const start = new Int32Array(4097);
  const length = new Int32Array(4097);
  let next = 258;
  let bits = 9;
  let buffer = 0;
  let held = 0;
  let o = 0;
  let prevAt = -1;
  let prevLen = 0;
  for (let i = 0; ; ) {
    while (held < bits && i < src.length) {
      buffer = ((buffer << 8) | src[i++]) & 0xffffff;
      held += 8;
    }
    if (held < bits) break;
    const code = (buffer >> (held - bits)) & ((1 << bits) - 1);
    held -= bits;
    if (code === 257 || o >= size) break;
    if (code === 256) {
      next = 258;
      bits = 9;
      prevAt = -1;
      continue;
    }
    const at = o;
    if (code < 256) out[o++] = code;
    else if (code < next && code >= 258) {
      for (let k = 0; k < length[code] && o < size; k++) out[o++] = out[start[code] + k];
    } else if (code === next && prevAt >= 0) {
      for (let k = 0; k < prevLen && o < size; k++) out[o++] = out[prevAt + k];
      if (o < size) out[o++] = out[prevAt];
    } else break; // damaged
    if (prevAt >= 0 && next < 4096) {
      start[next] = prevAt;
      length[next] = prevLen + 1;
      next++;
    }
    prevAt = at;
    prevLen = o - at;
    if (next >= (1 << bits) - 1 && bits < 12) bits++;
  }
  return out;
}

async function inflate(src: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([src as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The first image of a TIFF file, or null when it is of a kind not handled here. */
export async function decodeTiff(bytes: Uint8Array): Promise<Pixels | null> {
  if (!isTiff(bytes)) return null;
  try {
    const little = bytes[0] === 0x49;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (o: number) => v.getUint16(o, little);
    const u32 = (o: number) => v.getUint32(o, little);

    const tags = new Map<number, number[]>();
    const dir = u32(4);
    for (let i = 0, n = u16(dir); i < n; i++) {
      const at = dir + 2 + i * 12;
      const type = u16(at + 2);
      const count = u32(at + 4);
      const size = ({ 1: 1, 3: 2, 4: 4 } as Record<number, number>)[type];
      if (!size || count > 1_000_000) continue;
      const from = size * count <= 4 ? at + 8 : u32(at + 8);
      tags.set(u16(at), Array.from({ length: count }, (_, k) => (size === 1 ? v.getUint8(from + k) : size === 2 ? u16(from + k * 2) : u32(from + k * 4))));
    }
    const one = (tag: number, dflt: number) => tags.get(tag)?.[0] ?? dflt;

    const width = one(256, 0);
    const height = one(257, 0);
    const samples = one(277, 1);
    const depth = tags.get(258) ?? [1];
    const compression = one(259, 1);
    const photometric = one(262, 1); // 0 white is zero, 1 black is zero, 2 RGB, 3 palette
    const predictor = one(317, 1);
    const planar = one(284, 1);
    if (!width || !height || width * height > MAX_PIXELS || samples > 8) return null;
    if (depth.some((d) => d !== depth[0]) || (depth[0] !== 8 && depth[0] !== 16) || planar !== 1 || photometric > 3 || predictor > 2) return null;
    if (samples < (photometric === 2 ? 3 : 1) || one(339, 1) !== 1) return null;

    const wide = depth[0] / 8; // bytes per sample
    // Strips are full-width tiles.
    const tiled = tags.has(324);
    const tileW = tiled ? one(322, width) : width;
    const tileH = tiled ? one(323, height) : Math.min(one(278, height), height);
    const offsets = (tiled ? tags.get(324) : tags.get(273)) ?? [];
    const counts = (tiled ? tags.get(325) : tags.get(279)) ?? [];
    const across = Math.ceil(width / tileW);
    const palette = tags.get(320);
    const extra = one(338, 0); // what a sample past the colors is: 1 alpha already multiplied in, 2 plain alpha
    const colors = photometric === 2 ? 3 : 1;
    const hasAlpha = samples > colors && (extra === 1 || extra === 2);
    const data = new Uint8ClampedArray(width * height * 4);

    for (let t = 0; t < offsets.length; t++) {
      const x0 = (t % across) * tileW;
      const y0 = Math.floor(t / across) * tileH;
      const rows = tiled ? tileH : Math.min(tileH, height - y0);
      if (rows <= 0) break;
      const stride = tileW * samples * wide;
      const raw = bytes.subarray(offsets[t], offsets[t] + (counts[t] ?? bytes.length));
      const px =
        compression === 1 ? raw.slice() : compression === 5 ? unpackLzw(raw, stride * rows) : compression === 32773 ? unpackBits(raw, stride * rows) : compression === 8 || compression === 32946 ? await inflate(raw) : null;
      if (!px) return null;
      const tile = new DataView(px.buffer, px.byteOffset, px.byteLength);
      const limit = Math.min(rows, Math.floor(px.length / stride));
      if (predictor === 2)
        for (let y = 0; y < limit; y++)
          for (let i = samples; i < tileW * samples; i++) {
            const at = y * stride + i * wide;
            if (wide === 1) px[at] = px[at] + px[at - samples];
            else tile.setUint16(at, tile.getUint16(at, little) + tile.getUint16(at - samples * 2, little), little);
          }
      const high = wide === 2 && little ? 1 : 0; // of a 16-bit sample only the high byte is shown
      for (let y = 0; y < limit && y0 + y < height; y++)
        for (let x = 0; x < tileW && x0 + x < width; x++) {
          const at = y * stride + x * samples * wide;
          const to = ((y0 + y) * width + x0 + x) * 4;
          const sample = (i: number) => px[at + i * wide + high];
          let rgb: [number, number, number];
          if (photometric === 2) rgb = [sample(0), sample(1), sample(2)];
          else if (photometric === 3 && palette) {
            const n = palette.length / 3;
            const c = px[at];
            rgb = [palette[c] >> 8, palette[c + n] >> 8, palette[c + 2 * n] >> 8];
          } else {
            const g = photometric === 0 ? 255 - sample(0) : sample(0);
            rgb = [g, g, g];
          }
          const a = hasAlpha ? sample(colors) : 255;
          const un = hasAlpha && extra === 1 && a > 0 ? 255 / a : 1;
          data[to] = rgb[0] * un;
          data[to + 1] = rgb[1] * un;
          data[to + 2] = rgb[2] * un;
          data[to + 3] = a;
        }
    }
    return { width, height, data };
  } catch {
    return null;
  }
}
