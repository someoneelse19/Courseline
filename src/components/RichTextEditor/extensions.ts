// What Canvas's editor writes that Tiptap does not know by itself.
import { Extension, Node } from '@tiptap/core';
import { Image as ImageNode } from '@tiptap/extension-image';

// The text-entry editor, with the tools of Canvas's Rich Content Editor: block formats (paragraph, headings 2–4,
// preformatted), font size, bold/italic/underline/strikethrough, text and highlight color, superscript/subscript,
// alignment, bulleted and numbered lists with their marker styles, indent/outdent, left-to-right / right-to-left,
// links, images (upload or address), documents (upload), equations (LaTeX, drawn by Canvas as images), tables,
// horizontal line, clear formatting, undo/redo, an HTML view, the element path, a word count and the keyboard shortcuts.
// Built on Tiptap (ProseMirror); loaded only when the editor opens. Its HTML goes through cleanEditorHtml() on the way out.
// Not here (Canvas-only): recording media, apps (LTI tools), links to course content, the accessibility checker.

export const MAX_INDENT = 8;
export const BLOCK_TYPES = ['paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'bulletList', 'orderedList', 'tableCell', 'tableHeader'];

/** Attributes Canvas's editor writes that Tiptap does not: text direction, paragraph indentation, list marker style. */
export const BlockExtras = Extension.create({
  name: 'blockExtras',
  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          dir: {
            default: null,
            parseHTML: (el) => (['ltr', 'rtl'].includes(el.getAttribute('dir') ?? '') ? el.getAttribute('dir') : null),
            renderHTML: (a) => (a.dir ? { dir: a.dir } : {}),
          },
        },
      },
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (el) => Math.min(MAX_INDENT, Math.round((parseInt(el.style.paddingLeft, 10) || 0) / 40)),
            renderHTML: (a) => (a.indent ? { style: `padding-left: ${a.indent * 40}px` } : {}),
          },
        },
      },
      {
        types: ['bulletList', 'orderedList'],
        attributes: {
          listStyleType: {
            default: null,
            parseHTML: (el) => el.style.listStyleType || null,
            renderHTML: (a) => (a.listStyleType ? { style: `list-style-type: ${a.listStyleType}` } : {}),
          },
        },
      },
    ];
  },
});

/** Images keep Canvas's equation markers, so an equation can be opened and edited again. */
export const CanvasImage = ImageNode.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: { default: null },
      'data-equation-content': { default: null },
    };
  },
});

/** Someone named with @ in a discussion reply (lib/mentions.ts): kept whole, so editing the reply does not lose it. */
export const CanvasMention = Node.create({
  name: 'canvasMention',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute('data-mention'), renderHTML: (a) => ({ 'data-mention': a.id }) },
      name: { default: '', parseHTML: (el) => el.textContent, renderHTML: () => ({}) },
    };
  },
  parseHTML: () => [{ tag: 'span[data-mention]', priority: 100 }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', { class: 'mceNonEditable mention', ...HTMLAttributes }, node.attrs.name],
  renderText: ({ node }) => node.attrs.name,
});
