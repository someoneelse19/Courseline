import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { prepareDeck, tidySlides, type PreparedDeck } from './pptxPrepare';
import { autoNumber } from './pptxText';

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rels = (...r: [string, string, string][]) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${r.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const sp = (ph: string, body: string, spPr = '<p:spPr/>', style = '') => `<p:sp><p:nvSpPr><p:cNvPr id="2" name="x"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr>${spPr}${style}<p:txBody>${body}</p:txBody></p:sp>`;
const para = (text: string, pPr = '') => `<a:p>${pPr}<a:r><a:rPr/><a:t>${text}</a:t></a:r></a:p>`;

async function deck(shapes: string, options: { layout?: string; pres?: string } = {}) {
  const zip = new JSZip();
  zip.file('ppt/presentation.xml', `<p:presentation ${NS} ${options.pres ?? ''}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:defaultTextStyle></p:presentation>`);
  zip.file('ppt/_rels/presentation.xml.rels', rels(['rId1', 'slide', 'slides/slide1.xml']));
  zip.file('ppt/slides/slide1.xml', `<p:sld ${NS}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`);
  zip.file('ppt/slides/_rels/slide1.xml.rels', rels(['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']));
  zip.file('ppt/slideLayouts/slideLayout1.xml', `<p:sldLayout ${NS}><p:cSld><p:spTree>${sp('<p:ph type="body" idx="10"/>', '<a:bodyPr anchor="ctr"/><a:lstStyle><a:lvl1pPr><a:buClr><a:srgbClr val="DE3831"/></a:buClr><a:defRPr sz="2000"/></a:lvl1pPr><a:lvl2pPr><a:buFont typeface="Arial"/><a:buChar char="–"/></a:lvl2pPr></a:lstStyle><a:p/>')}${options.layout ?? ''}</p:spTree></p:cSld></p:sldLayout>`);
  zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels(['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']));
  zip.file('ppt/slideMasters/slideMaster1.xml', `<p:sldMaster ${NS}><p:cSld><p:spTree/></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2"/><p:txStyles><p:titleStyle/><p:bodyStyle><a:lvl1pPr marL="228600" indent="-228600"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:buFont typeface="Wingdings"/><a:buChar char="§"/><a:defRPr sz="2800"><a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr><a:lvl2pPr marL="685800" indent="-228600"><a:buChar char="•"/><a:defRPr sz="2400"/></a:lvl2pPr></p:bodyStyle></p:txStyles></p:sldMaster>`);
  zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels(['rId1', 'theme', '../theme/theme1.xml']));
  zip.file('ppt/theme/theme1.xml', '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="x"><a:dk1><a:srgbClr val="112233"/></a:dk1></a:clrScheme><a:fontScheme name="x"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont><a:minorFont><a:latin typeface="Trebuchet MS"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>');
  const prepared = await prepareDeck(zip);
  const slide = new DOMParser().parseFromString(await zip.file('ppt/slides/slide1.xml')!.async('string'), 'application/xml');
  return { prepared, slide, zip };
}
const find = (prepared: PreparedDeck, text: string) => [...prepared.texts.values()].flatMap((b) => b.paragraphs).find((p) => p.runs.some((r) => r.text.includes(text)))!;
const BODY = '<p:ph type="body" idx="10"/>';

describe('prepareDeck: what text inherits', () => {
  it('takes size, font, bullet and indent from the layout, the master and the theme', async () => {
    const { prepared } = await deck(sp(BODY, `<a:bodyPr/><a:lstStyle/>${para('One')}${para('Two', '<a:pPr lvl="1"/>')}`));
    const one = find(prepared, 'One');
    expect(one.runs[0].style).toMatchObject({ size: 20, font: 'Trebuchet MS', color: '#112233' });
    expect(one).toMatchObject({ marginLeft: 18, indent: -18, line: { share: 0.9 } });
    expect(one.bullet).toMatchObject({ text: '▪', color: '#DE3831' });
    expect(find(prepared, 'Two').bullet?.text).toBe('–');
  });

  it('obeys "no bullet", and gives an empty line none', async () => {
    const { prepared } = await deck(sp(BODY, `<a:bodyPr/><a:lstStyle/>${para('Plain', '<a:pPr marL="0" indent="0"><a:buNone/></a:pPr>')}<a:p/>`));
    expect(find(prepared, 'Plain').bullet).toBeNull();
    expect([...prepared.texts.values()].some((b) => b.paragraphs.some((p) => !p.runs.length && p.bullet))).toBe(false);
  });

  it('numbers in a row, and starts again after other text', async () => {
    const auto = '<a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr>';
    const { prepared } = await deck(sp(BODY, `<a:bodyPr/><a:lstStyle/>${para('A', auto)}${para('B', auto)}${para('between')}${para('C', auto)}`));
    expect(['A', 'B', 'C'].map((t) => find(prepared, t).bullet?.text)).toEqual(['1.', '2.', '1.']);
    expect(autoNumber('romanUcPeriod', 9)).toBe('IX.');
    expect(autoNumber('alphaLcParenBoth', 27)).toBe('(aa)');
  });
});

describe('prepareDeck: what the library is given', () => {
  it('a marker instead of the text, and the inherited anchor', async () => {
    const { slide } = await deck(sp(BODY, `<a:bodyPr/><a:lstStyle/>${para('Secret')}`));
    expect(slide.documentElement.textContent).toMatch(/^courseline-text-\d+$/);
    expect(slide.getElementsByTagNameNS('*', 'bodyPr')[0].getAttribute('anchor')).toBe('ctr');
  });

  it('a second, empty column for a table with one', async () => {
    const { slide, prepared } = await deck(`<p:graphicFrame><a:graphic><a:graphicData><a:tbl><a:tblGrid><a:gridCol w="1270000"/></a:tblGrid><a:tr h="1"><a:tc><a:txBody><a:bodyPr/>${para('cell')}</a:txBody><a:tcPr/></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>`);
    expect(Array.from(slide.getElementsByTagNameNS('*', 'gridCol'), (c) => c.getAttribute('w'))).toEqual(['1270000', '0']);
    expect([...prepared.texts.values()].find((b) => b.columns)?.columns).toEqual([100]);
  });

  it('a flipped picture inside a flipped group', async () => {
    const { slide } = await deck('<p:pic><p:blipFill/><p:spPr><a:xfrm flipH="1" rot="600000"><a:off x="5" y="6"/><a:ext cx="900000" cy="800000"/></a:xfrm></p:spPr></p:pic>');
    const xfrm = slide.getElementsByTagNameNS('*', 'grpSpPr')[0].firstElementChild!;
    expect(xfrm.getAttribute('flipH')).toBe('1');
    expect(xfrm.getAttribute('rot')).toBe('-600000');
    expect(slide.getElementsByTagNameNS('*', 'pic')[0].parentElement?.localName).toBe('grpSp');
  });

  it('one outline for a drawing with several, and none where the file says so', async () => {
    const path = '<a:path w="10" h="10"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="5" y="5"/></a:lnTo><a:close/></a:path>';
    const style = '<p:style><a:lnRef idx="2"><a:schemeClr val="accent1"/></a:lnRef></p:style>';
    const { slide } = await deck(sp('', '<a:bodyPr/><a:p/>', `<p:spPr><a:custGeom><a:pathLst>${path}${path}</a:pathLst></a:custGeom><a:ln><a:noFill/></a:ln></p:spPr>`, style));
    expect(slide.getElementsByTagNameNS('*', 'path').length).toBe(1);
    expect(slide.getElementsByTagNameNS('*', 'moveTo').length).toBe(2);
    expect(slide.getElementsByTagNameNS('*', 'lnRef').length).toBe(0);
  });

  it('a drawing for a bent connector', async () => {
    const { slide } = await deck('<p:cxnSp><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1000" cy="400"/></a:xfrm><a:prstGeom prst="bentConnector4"><a:avLst><a:gd name="adj1" fmla="val -10000"/></a:avLst></a:prstGeom></p:spPr></p:cxnSp>');
    expect(Array.from(slide.getElementsByTagNameNS('*', 'pt'), (p) => [p.getAttribute('x'), p.getAttribute('y')].join(','))).toEqual(['0,0', '-100,0', '-100,200', '1000,200', '1000,400']);
  });

  it('nothing to do without a presentation', async () => {
    expect((await prepareDeck(new JSZip())).texts.size).toBe(0);
  });
});

describe('tidySlides', () => {
  it('puts the text where its marker was, even behind a bullet of the library, with the slide number', async () => {
    const { prepared } = await deck(sp('', `<a:bodyPr/><a:lstStyle/>${para('  kept  &lt;b&gt;')}<a:p><a:fld type="slidenum"><a:t>9</a:t></a:fld></a:p>`), { pres: 'firstSlideNum="4"' });
    const key = [...prepared.texts].find(([, b]) => b.paragraphs.length === 2)![0];
    const slide = document.createElement('div');
    slide.innerHTML = `<div class="text-wrapper"><p><span>•</span><span>courseline-text-${key}</span></p></div><img width="30" height="200">`;
    tidySlides([slide], prepared);
    expect(Array.from(slide.querySelectorAll('p'), (p) => p.textContent)).toEqual(['  kept  <b>', '4']);
    expect(slide.querySelector('p')!.style.whiteSpace).toBe('pre-wrap');
    expect(slide.querySelector('b')).toBeNull();
    expect(slide.querySelector('img')!.style.height).toBe('200px');
  });
});
