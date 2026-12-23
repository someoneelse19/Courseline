import { withFontFallback } from '../../lib/officeFonts';
import { fixPictures } from '../../lib/officePictures';
import { drawDocxCharts } from '../../lib/docxCharts';
import { prepareDocument, tidyDocument } from '../../lib/docxPrepare';
import { officeFrame, OfficeStatus, useOfficeRender, zoomVar } from './officeRender';

/** The rendered document's fonts with fallbacks: inline styles and docx-preview's own stylesheet. */
function addFontFallbacks(host: HTMLElement) {
  host.querySelectorAll<HTMLElement>('[style*="font-family"]').forEach((el) => {
    if (!el.style.fontFamily.startsWith('var(')) el.style.fontFamily = withFontFallback(el.style.fontFamily);
  });
  host.querySelectorAll('style').forEach((style) => {
    // Not inside @font-face, where font-family names the embedded font and takes no list.
    const faces: string[] = [];
    const css = (style.textContent ?? '').replace(/@font-face\s*{[^}]*}/g, (face) => `\u0000${faces.push(face) - 1}\u0000`);
    style.textContent = css
      // The theme's fonts are variables (--docx-minorHAnsi-font): those get their stand-ins where they are set.
      .replace(/(--docx-[\w-]+-font:)\s*([^;}]+)/g, (_, name: string, family: string) => `${name} ${withFontFallback(family.trim())}`)
      .replace(/font-family:\s*([^;}]+)/g, (all, family: string) => (/^var\(/.test(family.trim()) ? all : `font-family: ${withFontFallback(family.trim())}`))
      .replace(/\u0000(\d+)\u0000/g, (_, i: string) => faces[Number(i)]);
  });
}

export function DocxViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  const { ref, status, fit } = useOfficeRender(fileUrl, async (bytes, host) => {
    const [{ renderAsync }, { default: JSZip }] = await Promise.all([import('docx-preview'), import('jszip')]);
    // docx-preview leaves charts out; they go in as SVG pictures (lib/docxCharts.ts).
    const zip = await JSZip.loadAsync(bytes);
    await drawDocxCharts(zip);
    // The rest of what it leaves out or misreads: see lib/docxPrepare.ts.
    const look = await prepareDocument(zip).catch((err) => {
      console.warn('[file viewer] could not prepare the document; drawing it as it is', err);
      return null;
    });
    await renderAsync(look ? await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' }) : bytes, host, undefined, { className: 'docx', inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true });
    addFontFallbacks(host);
    if (look) tidyDocument(host, look);
    await fixPictures(host);
    // Hyperlinks come straight from the document: keep only web/mail links, never javascript: and co.
    host.querySelectorAll('a').forEach((a) => {
      const href = a.getAttribute('href') ?? '';
      if (/^(https?:|mailto:)/i.test(href)) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      } else a.removeAttribute('href');
    });
  });
  return (
    <>
      <OfficeStatus status={status} what="Word document" />
      <div ref={ref} data-scroll-frame style={zoomVar(zoom * fit)} className={`${officeFrame} ${status.state === 'ready' ? '' : 'hidden'}`} />
    </>
  );
}
