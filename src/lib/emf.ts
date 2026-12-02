// Windows Enhanced Metafiles (.emf): the vector pictures Office puts in older clip art and pasted drawings. No browser
// shows them, so they are turned into SVG here. Covers what drawings are made of: lines, polygons, curves, paths, pens,
// brushes, text and embedded bitmaps. EMF+ (a second, newer set of commands hidden in comments) is ignored; files that
// have it nearly always carry the plain commands too.

interface Pen {
  color: string | null;
  width: number;
  dash: number;
}
interface Font {
  size: number;
  bold: boolean;
  italic: boolean;
  family: string;
  angle: number;
}
type Matrix = [number, number, number, number, number, number];

interface State {
  pen: Pen;
  brush: string | null;
  font: Font;
  textColor: string;
  textAlign: number;
  evenOdd: boolean;
  world: Matrix;
  windowOrg: [number, number];
  windowExt: [number, number];
  viewOrg: [number, number];
  viewExt: [number, number];
  mapMode: number;
  at: [number, number];
}

const EMF_SIGNATURE = 0x464d4520; // " EMF"
const MAX_RECORDS = 200_000;

export function isEmf(bytes: Uint8Array): boolean {
  if (bytes.length < 88) return false;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return v.getUint32(0, true) === 1 && v.getUint32(40, true) === EMF_SIGNATURE;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const r2 = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);

/** b applied after a (the way GDI's row vectors multiply: point × a × b). */
function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The picture as SVG markup, or null when the bytes are not an EMF that can be drawn. */
export function emfToSvg(bytes: Uint8Array): string | null {
  if (!isEmf(bytes)) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const i32 = (o: number) => v.getInt32(o, true);
  const u32 = (o: number) => v.getUint32(o, true);
  const i16 = (o: number) => v.getInt16(o, true);
  const f32 = (o: number) => v.getFloat32(o, true);
  const color = (o: number) => `#${[v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2)].map((c) => c.toString(16).padStart(2, '0')).join('')}`;

  // The frame (the picture's edges) is in hundredths of a millimeter; drawing is in device pixels.
  const device: [number, number] = [i32(72) || 1, i32(76) || 1];
  const millimeters: [number, number] = [i32(80) || 1, i32(84) || 1];
  const perMm = [device[0] / millimeters[0], device[1] / millimeters[1]];
  let box = [(i32(24) / 100) * perMm[0], (i32(28) / 100) * perMm[1], (i32(32) / 100) * perMm[0], (i32(36) / 100) * perMm[1]];
  if (!(box[2] > box[0] && box[3] > box[1])) box = [i32(8), i32(12), i32(16) + 1, i32(20) + 1];
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  if (!(width > 0 && height > 0)) return null;

  let s: State = {
    pen: { color: '#000000', width: 1, dash: 0 },
    brush: '#ffffff',
    font: { size: 12, bold: false, italic: false, family: 'Arial', angle: 0 },
    textColor: '#000000',
    textAlign: 0,
    evenOdd: true,
    world: [1, 0, 0, 1, 0, 0],
    windowOrg: [0, 0],
    windowExt: [1, 1],
    viewOrg: [0, 0],
    viewExt: [1, 1],
    mapMode: 1,
    at: [0, 0],
  };
  const saved: State[] = [];
  const copy = (st: State): State => ({ ...st, world: [...st.world] });
  const objects = new Map<number, { kind: 'pen'; pen: Pen } | { kind: 'brush'; brush: string | null } | { kind: 'font'; font: Font }>();
  const out: string[] = [];
  let path: string[] | null = null; // the commands between BeginPath and EndPath
  let finished: string[] = [];

  /** Logical coordinates to the picture's own (device pixels). */
  const point = (x: number, y: number): [number, number] => {
    const wx = x * s.world[0] + y * s.world[2] + s.world[4];
    const wy = x * s.world[1] + y * s.world[3] + s.world[5];
    if (s.mapMode === 1) return [wx - s.windowOrg[0] + s.viewOrg[0], wy - s.windowOrg[1] + s.viewOrg[1]];
    return [((wx - s.windowOrg[0]) * s.viewExt[0]) / (s.windowExt[0] || 1) + s.viewOrg[0], ((wy - s.windowOrg[1]) * s.viewExt[1]) / (s.windowExt[1] || 1) + s.viewOrg[1]];
  };
  const scale = () => {
    const [x0, y0] = point(0, 0);
    const [x1, y1] = point(1, 0);
    return Math.hypot(x1 - x0, y1 - y0) || 1;
  };
  const p = (x: number, y: number) => point(x, y).map(r2).join(' ');

  const emit = (d: string, fill: boolean, stroke: boolean) => {
    const pen = stroke ? s.pen : null;
    const f = fill ? s.brush : null;
    if (!d || (!f && !pen?.color)) return;
    const w = pen?.color ? Math.max(1, pen.width * scale()) : 0;
    const dash = pen?.color && pen.dash >= 1 && pen.dash <= 4 ? ` stroke-dasharray="${[[], [4, 2], [1, 1], [4, 2, 1, 2], [4, 2, 1, 2, 1, 2]][pen.dash].map((n) => r2(n * w)).join(' ')}"` : '';
    out.push(`<path d="${d}" fill="${f ?? 'none'}"${f && s.evenOdd ? ' fill-rule="evenodd"' : ''}${pen?.color ? ` stroke="${pen.color}" stroke-width="${r2(w)}" stroke-linejoin="round" stroke-linecap="round"${dash}` : ''}/>`);
  };
  const draw = (d: string, fill: boolean, stroke: boolean) => (path ? path.push(d) : emit(d, fill, stroke));

  /** The points of a poly record: 16-bit pairs in the newer records, 32-bit in the older. */
  const points = (o: number, n: number, short: boolean): [number, number][] =>
    Array.from({ length: Math.max(0, n) }, (_, i) => (short ? [i16(o + i * 4), i16(o + i * 4 + 2)] : [i32(o + i * 8), i32(o + i * 8 + 4)]) as [number, number]);
  const lines = (pts: [number, number][], close: boolean) => (pts.length ? `M${pts.map(([x, y]) => p(x, y)).join('L')}${close ? 'Z' : ''}` : '');
  const curves = (pts: [number, number][]) => {
    let d = '';
    for (let i = 0; i + 2 < pts.length; i += 3) d += `C${pts.slice(i, i + 3).map(([x, y]) => p(x, y)).join(' ')}`;
    return d;
  };
  const ellipse = (l: number, t: number, r: number, b: number) => {
    const k = 0.5523;
    const cx = (l + r) / 2;
    const cy = (t + b) / 2;
    const rx = (r - l) / 2;
    const ry = (b - t) / 2;
    return `M${p(r, cy)}C${p(r, cy + ry * k)} ${p(cx + rx * k, b)} ${p(cx, b)}C${p(cx - rx * k, b)} ${p(l, cy + ry * k)} ${p(l, cy)}C${p(l, cy - ry * k)} ${p(cx - rx * k, t)} ${p(cx, t)}C${p(cx + rx * k, t)} ${p(r, cy - ry * k)} ${p(r, cy)}Z`;
  };

  const select = (id: number) => {
    if (id & 0x80000000) {
      const stock = id & 0xff;
      const grays = ['#ffffff', '#c0c0c0', '#808080', '#404040', '#000000'];
      if (stock <= 4) s.brush = grays[stock];
      else if (stock === 5) s.brush = null;
      else if (stock <= 8) s.pen = { color: [null, '#ffffff', '#000000'][stock === 8 ? 0 : stock === 6 ? 1 : 2], width: 1, dash: 0 };
      return;
    }
    const obj = objects.get(id);
    if (obj?.kind === 'pen') s.pen = obj.pen;
    else if (obj?.kind === 'brush') s.brush = obj.brush;
    else if (obj?.kind === 'font') s.font = obj.font;
  };

  /** A bitmap inside the file, put back behind the file header that makes it a .bmp. */
  const bitmap = (record: number, header: number, headerSize: number, bits: number, bitsSize: number, x: number, y: number, w: number, h: number) => {
    if (!headerSize || !bitsSize || record + bits + bitsSize > bytes.length || record + header + headerSize > bytes.length) return;
    const bmp = new Uint8Array(14 + headerSize + bitsSize);
    const bv = new DataView(bmp.buffer);
    bmp.set([0x42, 0x4d]);
    bv.setUint32(2, bmp.length, true);
    bv.setUint32(10, 14 + headerSize, true);
    bmp.set(bytes.subarray(record + header, record + header + headerSize), 14);
    bmp.set(bytes.subarray(record + bits, record + bits + bitsSize), 14 + headerSize);
    const [x0, y0] = point(x, y);
    const [x1, y1] = point(x + w, y + h);
    out.push(`<image x="${r2(Math.min(x0, x1))}" y="${r2(Math.min(y0, y1))}" width="${r2(Math.abs(x1 - x0))}" height="${r2(Math.abs(y1 - y0))}" preserveAspectRatio="none" href="data:image/bmp;base64,${toBase64(bmp)}"/>`);
  };

  const record = (type: number, o: number, size: number) => {
    const short = type >= 85 && type <= 91;
    switch (type) {
      case 2: // POLYBEZIER
      case 85: {
        const pts = points(o + 28, u32(o + 24), short);
        if (pts.length) draw(`M${p(...pts[0])}${curves(pts.slice(1))}`, false, true);
        break;
      }
      case 3: // POLYGON
      case 86:
        draw(lines(points(o + 28, u32(o + 24), short), true), true, true);
        break;
      case 4: // POLYLINE
      case 87:
        draw(lines(points(o + 28, u32(o + 24), short), false), false, true);
        break;
      case 5: // POLYBEZIERTO
      case 88:
      case 6: // POLYLINETO
      case 89: {
        const pts = points(o + 28, u32(o + 24), short);
        if (!pts.length) break;
        const body = type === 5 || type === 88 ? curves(pts) : pts.map(([x, y]) => `L${p(x, y)}`).join('');
        draw(path ? body : `M${p(...s.at)}${body}`, false, true);
        s.at = pts[pts.length - 1];
        break;
      }
      case 7: // POLYPOLYLINE
      case 90:
      case 8: // POLYPOLYGON
      case 91: {
        const n = u32(o + 24);
        let at = o + 32 + n * 4;
        let d = '';
        for (let i = 0; i < n; i++) {
          const count = u32(o + 32 + i * 4);
          d += lines(points(at, count, short), type === 8 || type === 91);
          at += count * (short ? 4 : 8);
        }
        draw(d, type === 8 || type === 91, true);
        break;
      }
      case 9:
        s.windowExt = [i32(o + 8), i32(o + 12)];
        break;
      case 10:
        s.windowOrg = [i32(o + 8), i32(o + 12)];
        break;
      case 11:
        s.viewExt = [i32(o + 8), i32(o + 12)];
        break;
      case 12:
        s.viewOrg = [i32(o + 8), i32(o + 12)];
        break;
      case 17:
        s.mapMode = u32(o + 8);
        break;
      case 19:
        s.evenOdd = u32(o + 8) !== 2;
        break;
      case 22:
        s.textAlign = u32(o + 8);
        break;
      case 24:
        s.textColor = color(o + 8);
        break;
      case 27: // MOVETOEX
        s.at = [i32(o + 8), i32(o + 12)];
        path?.push(`M${p(...s.at)}`);
        break;
      case 33:
        saved.push(copy(s));
        break;
      case 34: {
        const back = i32(o + 8);
        const index = back < 0 ? saved.length + back : back - 1;
        if (saved[index]) {
          s = copy(saved[index]);
          saved.length = index;
        }
        break;
      }
      case 35:
      case 36: {
        const m = [8, 12, 16, 20, 24, 28].map((d) => f32(o + d)) as Matrix;
        const mode = type === 35 ? 4 : u32(o + 32);
        s.world = mode === 1 ? [1, 0, 0, 1, 0, 0] : mode === 2 ? multiply(m, s.world) : mode === 3 ? multiply(s.world, m) : m;
        break;
      }
      case 37:
        select(u32(o + 8));
        break;
      case 38: // CREATEPEN
        objects.set(u32(o + 8), { kind: 'pen', pen: { color: (u32(o + 12) & 0xf) === 5 ? null : color(o + 24), width: i32(o + 16), dash: u32(o + 12) & 0xf } });
        break;
      case 95: // EXTCREATEPEN
        objects.set(u32(o + 8), { kind: 'pen', pen: { color: (u32(o + 28) & 0xf) === 5 ? null : color(o + 40), width: u32(o + 32), dash: u32(o + 28) & 0xf } });
        break;
      case 39: // CREATEBRUSHINDIRECT
        objects.set(u32(o + 8), { kind: 'brush', brush: u32(o + 12) === 1 ? null : color(o + 16) });
        break;
      case 40:
        objects.delete(u32(o + 8));
        break;
      case 82: {
        // EXTCREATEFONTINDIRECTW
        let family = '';
        for (let i = 0; i < 32; i++) {
          const c = v.getUint16(o + 40 + i * 2, true);
          if (!c) break;
          family += String.fromCharCode(c);
        }
        objects.set(u32(o + 8), { kind: 'font', font: { size: Math.abs(i32(o + 12)), angle: i32(o + 20) / 10, bold: i32(o + 28) >= 600, italic: v.getUint8(o + 32) !== 0, family: family || 'Arial' } });
        break;
      }
      case 42:
        draw(ellipse(i32(o + 8), i32(o + 12), i32(o + 16), i32(o + 20)), true, true);
        break;
      case 43:
      case 44: {
        const [l, t, r, b] = [8, 12, 16, 20].map((d) => i32(o + d));
        draw(lines([[l, t], [r, t], [r, b], [l, b]], true), true, true);
        break;
      }
      case 54: // LINETO
        if (path) path.push(`L${p(i32(o + 8), i32(o + 12))}`);
        else emit(`M${p(...s.at)}L${p(i32(o + 8), i32(o + 12))}`, false, true);
        s.at = [i32(o + 8), i32(o + 12)];
        break;
      case 59:
        path = [];
        break;
      case 60:
        finished = path ?? [];
        path = null;
        break;
      case 61:
        path?.push('Z');
        break;
      case 62:
      case 63:
      case 64: // FILLPATH, STROKEANDFILLPATH, STROKEPATH
        emit(finished.join(''), type !== 64, type !== 62);
        finished = [];
        break;
      case 68:
        finished = [];
        path = null;
        break;
      case 81: // STRETCHDIBITS
        bitmap(o, u32(o + 48), u32(o + 52), u32(o + 56), u32(o + 60), i32(o + 24), i32(o + 28), i32(o + 72), i32(o + 76));
        break;
      case 76: // BITBLT
      case 77: {
        // STRETCHBLT
        const [x, y, w, h] = [24, 28, 32, 36].map((d) => i32(o + d));
        if (u32(o + 88)) bitmap(o, u32(o + 84), u32(o + 88), u32(o + 92), u32(o + 96), x, y, w, h);
        else if (u32(o + 40) === 0x00f00021 && s.brush) emit(lines([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true), true, false); // a rectangle of the brush color
        break;
      }
      case 84: {
        // EXTTEXTOUTW
        const n = u32(o + 44);
        const start = o + u32(o + 48);
        if (!n || start + n * 2 > o + size || u32(o + 52) & 0x10) break; // 0x10: glyph numbers, not characters
        let text = '';
        for (let i = 0; i < n; i++) text += String.fromCharCode(v.getUint16(start + i * 2, true));
        if (!text.trim()) break;
        const [x, y] = point(...((s.textAlign & 1 ? s.at : [i32(o + 36), i32(o + 40)]) as [number, number]));
        const em = s.font.size * scale();
        const baseline = (s.textAlign & 24) === 24 ? 0 : s.textAlign & 8 ? -0.2 * em : 0.8 * em;
        const anchor = (s.textAlign & 6) === 6 ? 'middle' : s.textAlign & 2 ? 'end' : 'start';
        out.push(
          `<text x="${r2(x)}" y="${r2(y + baseline)}" font-family="${esc(s.font.family)}, Arial, sans-serif" font-size="${r2(em)}" fill="${s.textColor}" text-anchor="${anchor}" xml:space="preserve"${s.font.bold ? ' font-weight="bold"' : ''}${s.font.italic ? ' font-style="italic"' : ''}${s.font.angle ? ` transform="rotate(${r2(-s.font.angle)} ${r2(x)} ${r2(y)})"` : ''}>${esc(text)}</text>`,
        );
        break;
      }
    }
  };

  try {
    let o = 0;
    for (let i = 0; i < MAX_RECORDS && o + 8 <= bytes.length; i++) {
      const type = u32(o);
      const size = u32(o + 4);
      if (type === 14 || size < 8 || o + size > bytes.length) break;
      try {
        record(type, o, size);
      } catch (err) {
        if (!(err instanceof RangeError)) throw err; // a damaged record: leave it out, draw the rest
      }
      o += size;
    }
  } catch {
    return null;
  }
  if (!out.length) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${[box[0], box[1], width, height].map(r2).join(' ')}" width="${r2(width)}" height="${r2(height)}" preserveAspectRatio="none">${out.join('')}</svg>`;
}
