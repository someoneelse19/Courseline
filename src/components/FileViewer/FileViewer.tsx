import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buttonClass, iconButtonClass, Spinner } from '../ui';
import { OverlayPanel } from '../Overlay';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import { getFileExtension, getFileTypeCategory, PREVIEWABLE, UNZOOMED } from './fileTypes';
import { useResolvedFile } from './useResolvedFile';
import { stepZoom } from './zoom';
import { PageControls, ZoomControls } from './ViewerToolbar';
import { usePagination } from './usePagination';
import { usePinchZoom } from './usePinchZoom';
import { PagePanel } from './PagePanel';
import { CodeViewer } from './CodeViewer';
import { ImageViewer } from './ImageViewer';
import { PdfViewer } from './PdfViewer';
import { DocxViewer } from './DocxViewer';
import { ExcelViewer } from './ExcelViewer';
import { PptxViewer } from './PptxViewer';
import { UnsupportedViewer } from './UnsupportedViewer';
import { MarkdownViewer, NotebookViewer, TextViewer } from './TextViewers';
import { MediaViewer } from './MediaViewer';

interface FileViewerProps {
  fileUrl: string;
  fileName: string;
  contentType?: string;
  onClose: () => void;
  /** A screen of its own (phones) instead of the shared overlay panel. */
  page?: boolean;
}

export function FileViewer({ fileUrl, fileName, contentType, onClose, page }: FileViewerProps) {
  const Shell = page ? PagePanel : OverlayPanel;
  const state = useResolvedFile(fileUrl, fileName, contentType);
  const [zoom, setZoomRaw] = useState(1);
  const bodyRef = useRef<HTMLDivElement>(null);
  const readyFile = state.status === 'ready' ? state.file : null;
  const category = readyFile ? getFileTypeCategory(getFileExtension(readyFile.name), readyFile.contentType) : 'unsupported';
  const pages = usePagination(bodyRef, category, zoom, !!readyFile);
  const place = useRef<{ index: number; frac: number } | null>(null);
  // Remember which page you're on (and how far into it), so zooming doesn't throw you to another page.
  const { anchor, restore } = pages;
  const setZoom = useCallback(
    (next: number | ((z: number) => number)) => {
      place.current = anchor();
      setZoomRaw(next);
    },
    [anchor],
  );
  useLayoutEffect(() => {
    if (place.current) restore(place.current);
    place.current = null;
  }, [zoom, restore]);

  // A pinch goes no smaller than the whole width, except on a sheet, which has no such size.
  const live = usePinchZoom(bodyRef, zoom, setZoomRaw, category === 'xlsx' ? undefined : 1, !!readyFile);

  // + / - / 0 zoom the open file (Ctrl/Cmd combinations are left to the browser's own page zoom).
  // Ignored while typing in a field, so entering "150" in the zoom box doesn't also press 0.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === '0') return setZoom(1);
      const step = e.key === '+' || e.key === '=' ? 1 : e.key === '-' ? -1 : 0;
      if (step) setZoom((z) => stepZoom(z, step));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setZoom]);

  if (state.status === 'loading')
    return (
      <Shell title={fileName} onClose={onClose}>
        <Spinner label={t('Loading file…')} />
      </Shell>
    );

  if (state.status === 'error')
    return (
      <Shell title={fileName} onClose={onClose}>
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <UiIcon name="file" className="h-10 w-10 text-faint" />
          <p className="text-sm text-muted">{t("This file can't be previewed here.")}</p>
          <p className="max-w-md text-xs text-muted">{state.reason}</p>
          {state.download && (
            <a
              href={state.download.url}
              download={state.download.name}
              className={buttonClass('primary', 'lg')}
            >
              {t('Download file')}
            </a>
          )}
        </div>
      </Shell>
    );

  const { url, downloadUrl, name } = state.file;
  const previewable = PREVIEWABLE.includes(category);
  const pageControls = pages.paged && pages.total > 0 && <PageControls label={pages.label} current={pages.current} total={pages.total} goTo={pages.goTo} />;
  const zoomControls = !UNZOOMED.includes(category) && <ZoomControls zoom={zoom} live={live} setZoom={setZoom} />;
  /* The only way a file is ever saved: an explicit click. Saves the local copy under its real name. */
  const download = previewable && (
    <a href={downloadUrl} download={name} title={t('Download')} className={page ? iconButtonClass() : buttonClass('primary', 'sm')}>
      <UiIcon name="download" className={page ? 'h-5 w-5' : undefined} />
      <span className={page ? 'sr-only' : ''}>{t('Download')}</span>
    </a>
  );
  // On a phone Download is beside the name, and zoom and page have a row of their own.
  const bars = page
    ? { action: download, toolbar: previewable && (zoomControls || pageControls) ? <>{zoomControls}{pageControls}</> : undefined }
    : { toolbar: previewable && <>{pageControls}{zoomControls}{download}</> };

  return (
    <Shell
      title={name}
      onClose={onClose}
      tall={previewable}
      {...bars}
    >
      <div ref={bodyRef} className="h-full [touch-action:pan-x_pan-y]">
        {category === 'code' && <CodeViewer fileUrl={url} fileName={name} zoom={zoom} />}
        {category === 'text' && <TextViewer fileUrl={url} zoom={zoom} />}
        {category === 'markdown' && <MarkdownViewer fileUrl={url} zoom={zoom} />}
        {category === 'notebook' && <NotebookViewer fileUrl={url} zoom={zoom} />}
        {(category === 'video' || category === 'audio') && <MediaViewer fileUrl={url} fileName={name} kind={category} />}
        {category === 'image' && <ImageViewer fileUrl={url} fileName={name} zoom={zoom} />}
        {category === 'pdf' && <PdfViewer fileUrl={url} zoom={zoom} />}
        {category === 'docx' && <DocxViewer fileUrl={url} zoom={zoom} />}
        {category === 'xlsx' && <ExcelViewer fileUrl={url} zoom={zoom} />}
        {category === 'pptx' && <PptxViewer fileUrl={url} zoom={zoom} />}
        {category === 'legacy-office' && (
          <UnsupportedViewer
            fileUrl={downloadUrl}
            fileName={name}
            note={t("This is an older Office format (.doc / .ppt) that browsers can't preview. Download it, or ask for a .docx / .pptx.")}
          />
        )}
        {category === 'unsupported' && <UnsupportedViewer fileUrl={downloadUrl} fileName={name} />}
      </div>
    </Shell>
  );
}
