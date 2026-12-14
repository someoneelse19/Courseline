// Finding things in Office XML, by local name (the prefixes differ between files).

export function parseXml(xml: string): Document {
  return new DOMParser().parseFromString(xml, 'application/xml');
}
/** Child elements with this local name (prefixes vary between files). */
export const kids = (el: Element | null | undefined, name: string): Element[] => (el ? [...el.children].filter((c) => c.localName === name) : []);
export const kid = (el: Element | null | undefined, name: string): Element | undefined => kids(el, name)[0];
export const path = (el: Element | null | undefined, ...names: string[]): Element | undefined => names.reduce<Element | undefined>((e, n) => kid(e, n), el ?? undefined);
export const val = (el: Element | null | undefined, name: string): string | undefined => kid(el, name)?.getAttribute('val') ?? undefined;
export const on = (el: Element | null | undefined, name: string, dflt = false): boolean => {
  const e = kid(el, name);
  if (!e) return dflt;
  const v = e.getAttribute('val');
  return v === null ? true : v === '1' || v === 'true';
};
export const num = (s: string | null | undefined): number | undefined => {
  if (s === null || s === undefined || s.trim() === '') return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};
