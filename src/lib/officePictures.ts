// Pictures inside Office files that browsers cannot show (EMF drawings, TIFF photos), or that the preview library labels
// with a type browsers refuse (SVG as "image/*"), swapped for something they can. Runs on the finished preview.
import { emfToSvg, isEmf } from './emf';
import { svgDataUrl } from './officeChart';
import { decodeTiff, isTiff } from './tiff';

/** A picture's bytes as an address a browser can show, or null when it needs no help (or cannot be helped). */
export async function showablePicture(bytes: Uint8Array): Promise<string | null> {
  if (isEmf(bytes)) {
    const svg = emfToSvg(bytes);
    return svg && svgDataUrl(svg);
  }
  if (isTiff(bytes)) {
    const px = await decodeTiff(bytes);
    if (!px) return null;
    const canvas = document.createElement('canvas');
    canvas.width = px.width;
    canvas.height = px.height;
    canvas.getContext('2d')?.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
    return canvas.toDataURL('image/png');
  }
  const head = new TextDecoder().decode(bytes.subarray(0, 400));
  if (/^﻿?\s*(<\?xml|<!--|<!DOCTYPE svg|<svg)/i.test(head) && /<svg[\s>]/i.test(new TextDecoder().decode(bytes.subarray(0, 4000)))) return svgDataUrl(new TextDecoder().decode(bytes));
  return null;
}

function bytesOfDataUrl(url: string): Uint8Array | null {
  const at = url.indexOf(';base64,');
  if (at < 0) return null;
  try {
    return Uint8Array.from(atob(url.slice(at + 8)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Types every browser shows as they are: not worth decoding again. */
const FINE = /^data:image\/(png|jpe?g|gif|webp|svg\+xml|bmp)[;,]/i;

async function replacement(url: string): Promise<string | null> {
  if (!url || FINE.test(url)) return null;
  let bytes: Uint8Array | null = null;
  if (url.startsWith('data:')) bytes = bytesOfDataUrl(url);
  else if (url.startsWith('blob:')) bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  return bytes && showablePicture(bytes);
}

/** Swaps every picture in the preview (including the ones used as a fill) that the browser cannot show. */
export async function fixPictures(host: HTMLElement): Promise<void> {
  const seen = new Map<string, Promise<string | null>>();
  const fixed = (url: string) => {
    if (!seen.has(url)) seen.set(url, replacement(url).catch(() => null));
    return seen.get(url)!;
  };
  await Promise.all([
    ...Array.from(host.querySelectorAll('img')).map(async (img) => {
      const src = await fixed(img.getAttribute('src') ?? '');
      if (src) img.src = src;
    }),
    ...Array.from(host.querySelectorAll('image')).map(async (image) => {
      const name = image.hasAttribute('href') ? 'href' : 'xlink:href';
      const src = await fixed(image.getAttribute(name) ?? '');
      if (src) image.setAttribute(name, src);
    }),
    ...Array.from(host.querySelectorAll<HTMLElement>('[style*="url("]')).map(async (el) => {
      const src = await fixed(/^url\(["']?(.*?)["']?\)$/.exec(el.style.backgroundImage)?.[1] ?? '');
      if (src) el.style.backgroundImage = `url("${src}")`;
    }),
  ]);
}
