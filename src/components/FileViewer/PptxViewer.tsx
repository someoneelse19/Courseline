import { t } from '../../i18n';
import { fixPictures } from '../../lib/officePictures';
import { prepareDeck, tidySlides } from '../../lib/pptxPrepare';
import { replaceChartNodes, slideChartSvgs } from '../../lib/pptxCharts';
import { officeFrame, OfficeStatus, useOfficeRender, zoomVar } from './officeRender';

// Slide shape comes from the file itself (<p:sldSz cx= cy=> in ppt/presentation.xml), so 4:3, 16:9 and
// custom sizes all get a correctly shaped slide instead of being squeezed into 16:9.
async function slideAspect(bytes: ArrayBuffer): Promise<number> {
  try {
    const { default: JSZip } = await import('jszip');
    const xml = (await (await JSZip.loadAsync(bytes)).file('ppt/presentation.xml')?.async('string')) ?? '';
    const tag = xml.match(/<p:sldSz\b[^>]*>/)?.[0] ?? '';
    const cx = Number(tag.match(/\bcx="(\d+)"/)?.[1]);
    const cy = Number(tag.match(/\bcy="(\d+)"/)?.[1]);
    return cx > 0 && cy > 0 ? cy / cx : 9 / 16;
  } catch {
    return 9 / 16;
  }
}

export function PptxViewer({ fileUrl, zoom }: { fileUrl: string; zoom: number }) {
  const { ref, status, fit } = useOfficeRender(fileUrl, async (bytes, host) => {
    const { init } = await import('pptx-preview');
    const width = Math.max(320, Math.min(host.clientWidth || 800, 1100));
    const height = Math.round(width * (await slideAspect(bytes)));
    const previewer = init(host, { width, height, mode: 'list' });
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(bytes);
    // The charts are drawn by lib/officeChart.ts instead of the library's ECharts (see lib/pptxCharts.ts).
    const charts = await slideChartSvgs(zip).catch(() => []);
    // The texts are drawn by lib/pptxText.ts, from a copy of the deck the library can read (see lib/pptxPrepare.ts).
    const deck = await prepareDeck(zip).catch((err) => {
      console.warn('[file viewer] could not prepare the presentation; drawing it as it is', err);
      return null;
    });
    await previewer.preview(deck ? await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' }) : bytes);
    const slides = Array.from(host.querySelectorAll<HTMLElement>('.pptx-preview-slide-wrapper'));
    replaceChartNodes(slides, charts, t('Chart'));
    if (deck) tidySlides(slides, deck);
    await fixPictures(host);
    // The library boxes all slides into a wrapper one slide tall that scrolls on its own. Let the
    // slides stack instead, so the viewer's single scroll area (and its page tracking) covers them all.
    const wrapper = host.querySelector<HTMLElement>('.pptx-preview-wrapper');
    if (wrapper) {
      wrapper.style.height = 'auto';
      wrapper.style.overflow = 'visible';
      wrapper.style.background = 'transparent'; // the library paints the gaps between slides black
    }
    // For a chart whose file has no title, the slide library draws a Chinese placeholder ("chart title").
    // PowerPoint shows nothing there, so blank it (charts render a moment later, hence the observer).
    const blankPlaceholder = () =>
      host.querySelectorAll('svg text').forEach((t) => {
        if (t.textContent?.trim() === '图表标题') t.textContent = '';
      });
    const observer = new MutationObserver(blankPlaceholder);
    observer.observe(host, { childList: true, subtree: true });
    blankPlaceholder();
    return () => {
      observer.disconnect();
      previewer.destroy();
    };
  });
  return (
    <>
      <OfficeStatus status={status} what="presentation" />
      <div ref={ref} data-scroll-frame style={zoomVar(zoom * fit)} className={`${officeFrame} ${status.state === 'ready' ? '' : 'hidden'}`} />
    </>
  );
}
