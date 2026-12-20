/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CANVAS_BASE_URL?: string;
  readonly VITE_CANVAS_API_TOKEN?: string;
  readonly VITE_USE_DEV_PROXY?: string;
  /** The hosted Canvas proxy (proxy/worker.js), e.g. https://api.courseline.app. Set for the courseline.app build. */
  readonly VITE_CANVAS_PROXY_URL?: string;
  /** Where crash reports go (reports/worker.js). Unset: the crash screen only offers to copy the details. */
  readonly VITE_REPORTS_URL?: string;
  /** The commit the build was made from, for crash reports. */
  readonly VITE_COMMIT?: string;
  readonly VITE_MS_CLIENT_ID?: string;
  readonly VITE_MS_TENANT_ID?: string;
}

/** Set by vite.config.ts from edition.json; read it through src/edition.ts. */
declare const __API_ONLY__: boolean;

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// The legacy PDF.js build has the same API (and types) as the main one but ships no typings of its own.
declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' {
  export * from 'pdfjs-dist';
}

declare module 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' {
  export const WorkerMessageHandler: unknown;
}
