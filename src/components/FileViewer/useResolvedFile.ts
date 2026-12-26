import { useEffect, useState } from 'react';
import { CanvasApiError } from '../../api/client';
import { useApi } from '../../context/AuthContext';
import { t } from '../../i18n';

interface ResolvedFile {
  url: string; // object URL the previews read
  /** The same bytes with no type, for the Download link: opened in a tab of its own, it is saved, never shown as a page. */
  downloadUrl: string;
  name: string;
  contentType?: string;
}

type ViewerState =
  | { status: 'loading' }
  // `download` is set when we know the signed link but couldn't fetch the bytes; it is only ever
  // offered behind an explicit "Download file" button.
  | { status: 'error'; reason: string; download?: { url: string; name: string } }
  | { status: 'ready'; file: ResolvedFile };

function describeFailure(err: unknown): string {
  if (err instanceof CanvasApiError) {
    if (err.reach === 'connected') return err.message;
    if (err.status === 0 && !import.meta.env.DEV) return t('The file could not be downloaded. Check your connection and try again.');
    if (err.status === 0)
      return t('Your browser blocked the download (CORS). Setting VITE_USE_DEV_PROXY=true in .env and restarting npm run dev usually fixes this.');
    if (err.status === 401 || err.status === 403) return t('Canvas denied access to this file (it may be locked or hidden).');
    if (err.status === 404) return t("Canvas couldn't find this file (it may have been deleted).");
    return t('Canvas returned an error ({status}).', { status: err.status });
  }
  return t('The file could not be loaded{detail}.', { detail: err instanceof Error && err.message ? ` (${err.message})` : '' });
}

/**
 * The type the preview's local copy gets. A blob: address belongs to Courseline's own origin, so an HTML or XML file
 * must never be one the browser would show as a page. SVG keeps its type, which <img> needs (and scripts in it do not
 * run there).
 */
export function previewType(type: string | undefined): string {
  if (!type) return 'application/octet-stream';
  return /html|xml(?:\s*;|$)/i.test(type) && !/^image\//i.test(type) ? 'text/plain' : type;
}

// Canvas links in page/assignment HTML point at its web UI (/courses/1/files/2), which needs a
// login session and can't be embedded. Instead: GET /files/:id (API token) -> pre-signed URL
// -> download the bytes -> show the local copy. Signed URLs expire, so nothing is cached.
export function useResolvedFile(fileUrl: string, fileName: string, contentType?: string) {
  const api = useApi();
  const [state, setState] = useState<ViewerState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    const local = (blob: Blob, type: string) => {
      const url = URL.createObjectURL(new Blob([blob], { type }));
      objectUrls.push(url);
      return url;
    };
    setState({ status: 'loading' });

    (async () => {
      const id = fileUrl.match(/\/files\/(\d+)/)?.[1];
      if (!id) {
        setState({ status: 'error', reason: t('This link is not a Canvas file.') });
        return;
      }

      let meta;
      try {
        meta = await api.getFile(id);
      } catch (err) {
        console.warn('[file viewer] lookup failed', err);
        if (!cancelled) setState({ status: 'error', reason: describeFailure(err) });
        return;
      }
      const type = meta['content-type'] ?? contentType;
      const name = meta.display_name || fileName;

      try {
        const blob = await api.downloadFile(meta.url);
        if (cancelled) return;
        const file = { url: local(blob, previewType(type ?? blob.type)), downloadUrl: local(blob, 'application/octet-stream'), name, contentType: type };
        setState({ status: 'ready', file });
      } catch (err) {
        console.warn('[file viewer] download failed', err);
        if (cancelled) return;
        setState({ status: 'error', reason: describeFailure(err), download: { url: meta.url, name } });
      }
    })();

    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [api, fileUrl, fileName, contentType]);

  return state;
}
