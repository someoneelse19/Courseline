// The fixed choices the toolbar and its menus offer.

export const FONT_SIZES = ['8pt', '9pt', '10pt', '11pt', '12pt', '14pt', '18pt', '24pt', '30pt', '36pt'];
export const COLORS = [
  '#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff',
  '#e03e2d', '#e67e23', '#f1c40f', '#2dc26b', '#3598db', '#b96ad9',
  '#ba372a', '#a35d00', '#9a7d00', '#169179', '#236fa1', '#843fa1',
];
export const BULLET_STYLES: [string | null, string][] = [[null, 'Default'], ['circle', 'Circle'], ['square', 'Square']];
export const NUMBER_STYLES: [string | null, string][] = [
  [null, 'Default'], ['lower-alpha', 'Lower alpha'], ['upper-alpha', 'Upper alpha'], ['lower-roman', 'Lower roman'], ['upper-roman', 'Upper roman'],
];
export const EQUATION_SNIPPETS = ['\\frac{a}{b}', '\\sqrt{x}', 'x^{2}', 'x_{i}', '\\sum_{i=1}^{n}', '\\int_{a}^{b}', '\\lim_{x \\to \\infty}', '\\pi', '\\alpha', '\\beta', '\\theta', '\\Delta', '\\le', '\\ge', '\\ne', '\\pm', '\\times', '\\div', '\\infty', '\\rightarrow'];

export const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
/** The keyboard shortcuts. Where the text is sent to people (`sends`), Shift+Enter sends it, and the line break keeps its other keys. */
export const shortcuts = (sends: boolean): [string, string][] => [
  [`${mod}+B`, 'Bold'], [`${mod}+I`, 'Italic'], [`${mod}+U`, 'Underline'], [`${mod}+Shift+S`, 'Strikethrough'],
  [`${mod}+.`, 'Superscript'], [`${mod}+,`, 'Subscript'], [`${mod}+E`, 'Code'], [`${mod}+K`, 'Link'],
  [`${mod}+Alt+2…4`, 'Heading 2–4'], [`${mod}+Alt+0`, 'Paragraph'], [`${mod}+Alt+C`, 'Preformatted'],
  [`${mod}+Shift+7`, 'Numbered list'], [`${mod}+Shift+8`, 'Bulleted list'], ['Tab / Shift+Tab', 'Indent / outdent a list item'],
  [`${mod}+Shift+L / E / R / J`, 'Align left / center / right / justify'], [`${mod}+Shift+B`, 'Quote'],
  [`${mod}+Z`, 'Undo'], [`${mod}+Shift+Z`, 'Redo'], ...(sends ? [['Shift+Enter', 'Send'], [`${mod}+Enter`, 'Line break']] as [string, string][] : [['Shift+Enter', 'Line break']] as [string, string][]), ['Esc', 'Close the editor (the draft is kept)'],
];

export type MenuId = 'block' | 'size' | 'color' | 'highlight' | 'align' | 'bullets' | 'numbers' | 'link' | 'image' | 'document' | 'equation' | 'table' | 'shortcuts';
