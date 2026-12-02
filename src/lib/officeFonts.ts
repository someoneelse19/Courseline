// A document names its fonts only ("Aptos", Word's default since 2023, or Calibri, Cambria...). A Mac or Linux browser
// usually has none of them and would fall back to its default serif, so each gets stand-ins of the same kind.
const GENERIC_FONT = /\b(serif|sans-serif|monospace|cursive|fantasy|system-ui)\b/i;
const SERIF_FONT = /cambria|georgia|times|garamond|palatino|book antiqua|constantia|baskerville|bookman|century schoolbook/i;
const MONO_FONT = /consolas|courier|mono|menlo|lucida console/i;
export function withFontFallback(family: string): string {
  if (!family.trim() || GENERIC_FONT.test(family)) return family;
  // The Mac's own copy goes by another name.
  if (/gill sans mt/i.test(family)) return `${family}, "Gill Sans", Aptos, Calibri, Carlito, "Helvetica Neue", Arial, sans-serif`;
  if (MONO_FONT.test(family)) return `${family}, Menlo, Consolas, "Courier New", monospace`;
  if (SERIF_FONT.test(family)) return `${family}, Cambria, Georgia, "Times New Roman", serif`;
  return `${family}, Aptos, Calibri, Carlito, "Helvetica Neue", Arial, sans-serif`;
}
