import { createContext, useContext } from 'react';

export interface OpenFile {
  url: string;
  name: string;
  type?: string;
}

/** The file open as a screen of its own (phones; FileViewerContext), or null. Its own file, so Overlay can read it. */
export const FilePageContext = createContext<{ file: OpenFile; close: () => void } | null>(null);

export const useFilePage = () => useContext(FilePageContext);
