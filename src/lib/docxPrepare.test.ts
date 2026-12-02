import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { documentCss, prepareDocument, scaleLineHeights, tidyDocument, type DocumentLook } from './docxPrepare';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"';
async function build(body: string, extra: Record<string, string> = {}) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file('word/document.xml', `<w:document ${W}><w:body>${body}</w:body></w:document>`);
  for (const [path, xml] of Object.entries(extra)) zip.file(path, xml);
  const look = await prepareDocument(zip);
  return { zip, look, xml: await zip.file('word/document.xml')!.async('string') };
}

describe('prepareDocument', () => {
  it('makes Symbol and Wingdings bullets ordinary characters', async () => {
    const level = (font: string, ch: string) => `<w:lvl><w:numFmt w:val="bullet"/><w:lvlText w:val="${ch}"/><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr></w:lvl>`;
    const { zip } = await build('', { 'word/numbering.xml': `<w:numbering ${W}><w:abstractNum>${level('Symbol', '')}${level('Wingdings', '')}${level('Courier New', 'o')}</w:abstractNum></w:numbering>` });
    const xml = await zip.file('word/numbering.xml')!.async('string');
    expect([...xml.matchAll(/lvlText w:val="(.)"/g)].map((m) => m[1])).toEqual(['•', '▪', 'o']);
    expect(xml).not.toMatch(/Symbol|Wingdings/);
    expect(xml).toContain('Courier New');
  });

  it('keeps what is inside a content control in a table cell', async () => {
    const { xml } = await build('<w:tbl><w:tr><w:tc><w:sdt><w:sdtPr/><w:sdtContent><w:p><w:r><w:t>kept</w:t></w:r></w:p></w:sdtContent></w:sdt></w:tc></w:tr></w:tbl>');
    expect(xml).not.toContain('sdt');
    expect(xml).toMatch(/<w:tc><w:p><w:r><w:t>kept/);
  });

  it('turns a drawn shape into an SVG picture, and leaves a text box alone', async () => {
    const shape = (inner: string, cy: number) => `<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline><wp:extent cx="952500" cy="${cy}"/><a:graphic><a:graphicData uri="x"><wps:wsp><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="${cy}"/></a:xfrm><a:prstGeom prst="line"/><a:ln w="12700"><a:solidFill><a:srgbClr val="37B6AE"/></a:solidFill></a:ln></wps:spPr>${inner}</wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice><mc:Fallback/></mc:AlternateContent>`;
    const { zip, xml } = await build(`<w:p><w:r>${shape('', 0)}</w:r></w:p><w:p><w:r>${shape('<wps:txbx><w:txbxContent><w:p/></w:txbxContent></wps:txbx>', 9)}</w:r></w:p>`);
    const svg = await zip.file('word/media/courseline-shape-1.svg')!.async('string');
    expect(svg).toContain('stroke="#37B6AE"');
    expect(svg).toContain('viewBox="0 0 952500 12700"'); // a level line still gets some height
    expect(xml.match(/pic:pic /g)?.length).toBe(1);
    expect(xml.match(/<mc:AlternateContent/g)?.length).toBe(1);
    expect(await zip.file('word/_rels/document.xml.rels')!.async('string')).toContain('media/courseline-shape-1.svg');
    expect(await zip.file('[Content_Types].xml')!.async('string')).toContain('image/svg+xml');
  });

  it('reads fixed tables, heading spaces through parents, and the default size', async () => {
    const styles = `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr/></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:styleId="Base"><w:pPr><w:pBdr><w:top w:val="single" w:space="7"/></w:pBdr><w:contextualSpacing/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Child"><w:basedOn w:val="Base"/></w:style></w:styles>`;
    const { look } = await build('<w:tbl><w:tblPr><w:tblLayout w:type="fixed"/></w:tblPr></w:tbl><w:tbl/>', { 'word/styles.xml': styles });
    expect(look.fixedTables).toEqual([true, false]);
    expect(look.defaultSize).toBe(10); // Word's own, when the file has none
    expect(look.styles.get('Child')).toEqual({ padTop: 7, padBottom: 0, tight: true });
  });
});

describe('the finished preview', () => {
  const look: DocumentLook = { styles: new Map([['Heading 2', { padTop: 7, padBottom: 5, tight: false }]]), fixedTables: [true], defaultSize: 10 };
  it('spaces headings and hangs bullets by the list\'s own indent', () => {
    const css = documentCss(look, 'p.docx-num-1-0 { display: list-item; text-indent: -18.00pt; }');
    expect(css).toContain('p.docx_heading-2 { padding-top: 7pt; padding-bottom: 5pt; }');
    expect(css).toMatch(/p\.docx-num-1-0:before \{[^}]*min-width: 18\.00pt/);
  });

  it('scales line spacing given as a share, not an exact height', () => {
    expect(scaleLineHeights('p { line-height: 1.08; } q { line-height: 14pt; }', 1.2)).toBe('p { line-height: 1.3; } q { line-height: 14pt; }');
  });

  it('fixes the columns of the tables that ask for it', () => {
    const host = document.createElement('div');
    host.innerHTML = '<div class="docx-wrapper"><section class="docx"><article><table style="table-layout: auto"></table></article></section></div>';
    tidyDocument(host, look);
    expect(host.querySelector('table')!.style.tableLayout).toBe('fixed');
  });
});
