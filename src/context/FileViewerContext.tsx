import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { FileViewerModal } from '../components/FileViewerModal';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { usePhone } from '../hooks/usePhone';
import { useAuth } from './AuthContext';
import { FilePageContext, type OpenFile } from './FilePageContext';
import { useLeave } from './LeaveContext';

// One shared file viewer for the whole app. Every file link goes through openFile(), so
// nothing downloads unless the user presses the explicit "Download file" button in the viewer.
// On a phone the file opens as a screen of its own (components/FilePage.tsx): it is kept in the history entry's state,
// so Back closes it, a reload keeps it, and turning the phone does not start it again. Elsewhere it opens over the page.

interface FileViewerValue {
  openFile: (url: string, name?: string, type?: string) => void;
}

const FileViewerContext = createContext<FileViewerValue | null>(null);

export function FileViewerProvider({ children }: { children: ReactNode }) {
  const { source, baseUrl } = useAuth();
  const { leave } = useLeave();
  const [file, setFile] = useState<OpenFile | null>(null);
  const phone = usePhone();
  const location = useLocation();
  const navigate = useNavigate();
  // The page it was opened over is left (Back, a link in the file): it goes too. Worked out while rendering, so that a file
  // the new screen opens as it appears is not taken for the old one's; nor is one a redirect opened (ModuleItemRedirect).
  const type = useNavigationType();
  const place = location.pathname + location.search;
  const [over, setOver] = useState(place);
  if (over !== place) {
    setOver(place);
    if (type !== 'REPLACE') setFile(null);
  }
  const here = useRef({ location, navigate });
  here.current = { location, navigate };
  const inPage = (location.state as { file?: OpenFile } | null)?.file;
  const openFile = useCallback(
    (url: string, name = 'File', type?: string) => {
      // Reading a file's bytes needs an access token. With the extension there is none, so the file opens in Canvas
      // itself (the student is signed in there) instead of showing an error.
      if (source === 'extension') {
        try {
          const target = new URL(url, baseUrl ?? window.location.origin);
          if (target.protocol === 'https:' || target.protocol === 'http:') leave(target.href, () => window.open(target.href, '_blank', 'noopener,noreferrer'));
        } catch {
          /* not an address: nothing to open */
        }
        return;
      }
      if (!phone) return setFile({ url, name, type });
      const { pathname, search, hash, state } = here.current.location;
      // From the viewer itself (a course search over it), the new file takes the old one's place.
      here.current.navigate({ pathname, search, hash }, { state: { ...(state as object | null), file: { url, name, type } }, replace: !!(state as { file?: OpenFile } | null)?.file });
    },
    [source, baseUrl, leave, phone],
  );
  const close = useCallback(() => setFile(null), []);
  const value = useMemo(() => ({ openFile }), [openFile]);
  const page = useMemo(() => (inPage ? { file: inPage, close: () => here.current.navigate(-1) } : null), [inPage]);

  return (
    <FileViewerContext.Provider value={value}>
      <FilePageContext.Provider value={page}>{children}</FilePageContext.Provider>
      <FileViewerModal isOpen={!!file} fileUrl={file?.url ?? ''} fileName={file?.name ?? ''} contentType={file?.type} onClose={close} />
    </FileViewerContext.Provider>
  );
}

export function useFileViewer(): FileViewerValue {
  const ctx = useContext(FileViewerContext);
  if (!ctx) throw new Error('useFileViewer must be used inside <FileViewerProvider>');
  return ctx;
}
