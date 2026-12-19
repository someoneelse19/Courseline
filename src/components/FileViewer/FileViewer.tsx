import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buttonClass, Spinner } from '../ui';
import { OverlayPanel } from '../Overlay';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import { getFileExtension, getFileTypeCategory, PREVIEWABLE, UNZOOMED } from './fileTypes';
import { useResolvedFile } from './useResolvedFile';
import { stepZoom } from './zoom';
import { PageControls, ZoomControls } from './ViewerToolbar';
import { usePagination } from './usePagination';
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
}

/** The viewer panel is the shared overlay panel. */
const Shell = OverlayPanel;

export function FileViewer({ fileUrl, fileName, contentType, onClose }: FileViewerProps) {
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

  return (
    <Shell
      title={name}
      onClose={onClose}
      tall={previewable}
      toolbar={
        previewable && (
          <>
            {pages.paged && pages.total > 0 && <PageControls label={pages.label} current={pages.current} total={pages.total} goTo={pages.goTo} />}
            {!UNZOOMED.includes(category) && <ZoomControls zoom={zoom} setZoom={setZoom} />}
            {/* The only way a file is ever saved: an explicit click. Saves the local copy under its real name. */}
            <a href={downloadUrl} download={name} className={buttonClass('primary', 'sm')}>
              <UiIcon name="download" />
              {t('Download')}
            </a>
          </>
        )
      }
    >
      <div ref={bodyRef} className="h-full">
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
