// The Content-Security-Policy put into index.html by vite.config.ts. Lives here so it can be tested.
//
// What it does: blocks plugins (object-src), re-pointing the page's base URL, forms posting elsewhere, and any
// script that is not from this site or the one package Monaco loads from on its CDN. In a build, an inline script runs
// only if its hash is listed (index.html's first-paint script; vite.config.ts computes it), so an injected one, an
// onclick="" or a javascript: address is blocked. The dev server keeps 'unsafe-inline': Vite injects scripts of its own.
// What it cannot do, and why:
//   - connect-src https:: the Canvas address is typed in by the user, so any https host has to be reachable; this
//     does not stop a script from sending data to an https site.
// Closing that needs a backend (see the security model in docs/security.md).

/**
 * Where the code viewer's editor (Monaco) loads from: @monaco-editor/loader's default address, up to the version. The
 * CDN serves every npm package, so allowing the whole host would allow anyone's script. csp.test.ts fails if an update
 * of the loader moves it.
 */
export const MONACO_CDN = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.55.1/';

/** The contents of the classic inline scripts in a page (what a CSP hash is made of). */
export function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

/** What an allowed embed is: a video player, or a page made to be embedded (it may have links and a search box). */
export interface Embed {
  kind: 'video' | 'page';
  /** The addresses on that host that are the embeddable player or widget. */
  path: RegExp;
}

/**
 * Frames instructors embed in Canvas pages that Courseline shows inline (components/HtmlContent.tsx), by origin. Frames
 * may load only from these hosts; any other embed is shown as a link to it instead.
 */
export const EMBEDS: Record<string, Embed> = {
  'https://player.vimeo.com': { kind: 'video', path: /^\/video\/\d+\/?$/ },
  'https://www.youtube.com': { kind: 'video', path: /^\/embed\/[\w-]+\/?$/ },
  'https://www.youtube-nocookie.com': { kind: 'video', path: /^\/embed\/[\w-]+\/?$/ },
  // LibGuides (Springshare LibApps): library research guides, served from one API host per region.
  ...Object.fromEntries(
    ['eu', 'us', 'ca', 'au'].map((region): [string, Embed] => [`https://lgapi-${region}.libapps.com`, { kind: 'page', path: /^\/widgets?(?:_c)?\.php$/ }]),
  ),
};

/** `scriptHashes`: the page's own inline scripts, as 'sha256-…' (builds only; the dev policy allows any). */
export function contentSecurityPolicy(dev: boolean, scriptHashes: string[] = []): string {
  const connect = ["'self'", 'https:', 'blob:', 'data:', ...(dev ? ['ws://localhost:*', 'ws://127.0.0.1:*', 'http://localhost:*'] : [])];
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval': PDF.js decodes some image formats with WebAssembly. No 'unsafe-eval'.
    `script-src 'self' ${dev ? "'unsafe-inline'" : scriptHashes.map((h) => `'${h}'`).join(' ')} 'wasm-unsafe-eval' ${MONACO_CDN}`.replace(/ {2,}/g, ' '),
    `style-src 'self' 'unsafe-inline' ${MONACO_CDN}`,
    "img-src 'self' data: blob: https:",
    // Video and audio placed directly in a page (<video>, <audio>) come from Canvas or any https host, like images.
    "media-src 'self' blob: https:",
    // blob:: the fonts a Word document embeds, which the viewer (docx-preview) loads from blob: addresses.
    `font-src 'self' data: blob: ${MONACO_CDN}`,
    `connect-src ${connect.join(' ')}`,
    "worker-src 'self' blob:",
    `frame-src 'self' ${Object.keys(EMBEDS).join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
