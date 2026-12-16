// Reading the spreadsheet's XML parts.

const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

export function parse(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml');
}
/** Child elements with this local name (namespace prefixes vary between files). */
export const kids = (el: Element | Document | null | undefined, name: string): Element[] =>
  el ? [...(el instanceof Document ? el.documentElement.children : el.children)].filter((c) => c.localName === name) : [];
export const kid = (el: Element | Document | null | undefined, name: string) => kids(el, name)[0];
export const all = (el: Element | Document, name: string): Element[] => [...el.getElementsByTagNameNS(NS_MAIN, name), ...el.getElementsByTagNameNS('*', name)].filter((v, i, a) => a.indexOf(v) === i);
