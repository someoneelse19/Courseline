// Names and paths of the export's documents and files.

import type { ExportFileInfo } from './types';

// ---------- names and paths ----------

/** Lowercase, accent-free, dash-separated; never empty. */
export function slugify(text: string, max = 60): string {
  const s = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');
  return s || 'untitled';
}

/** Keeps a file's own name but removes what zip tools and file systems dislike. */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  return cleaned.slice(0, 120) || 'file';
}

/** `name.ext`, or `name-2.ext`, `name-3.ext`… when `used` already has it. Adds the result to `used`. */
export function uniquePath(dir: string, base: string, ext: string, used: Set<string>): string {
  let n = 1;
  let path = `${dir}/${base}${ext}`;
  while (used.has(path.toLowerCase())) path = `${dir}/${base}-${++n}${ext}`;
  used.add(path.toLowerCase());
  return path;
}

/** A picture, by its type or, failing that, its name. */
export function isImageFile(f: { name: string; contentType?: string }): boolean {
  return /^image\//.test(f.contentType ?? '') || /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(f.name);
}

/** Gives a file its folder path (`files/…`) and, when it has text, its text path (`files-text/…`). */
export function assignFilePaths(file: ExportFileInfo, used: Set<string>, opts: { original: boolean }): void {
  const safe = safeFileName(file.name);
  const dot = safe.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ''];
  if (opts.original) file.path = uniquePath('files', base, ext, used);
  if (file.text) file.textPath = uniquePath('files-text', base, '.md', used);
}
