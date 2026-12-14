// Reading and changing the editor outside React: indent, direction, the element path and the HTML view's text.
import type { Editor } from '@tiptap/core';
import { cleanEditorHtml } from '../../lib/editorHtml';
import { MAX_INDENT } from './extensions';

/** Indent: list items nest (as Tab does); paragraphs and headings get 40px more padding per step, as in Canvas. */
export function changeIndent(editor: Editor, delta: 1 | -1) {
  if (editor.isActive('listItem')) {
    if (delta > 0) editor.chain().focus().sinkListItem('listItem').run();
    else editor.chain().focus().liftListItem('listItem').run();
    return;
  }
  const { state } = editor;
  const tr = state.tr;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
    if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return true;
    const indent = Math.max(0, Math.min(MAX_INDENT, (Number(node.attrs.indent) || 0) + delta));
    if (indent !== node.attrs.indent) tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent });
    return false;
  });
  if (tr.docChanged) editor.view.dispatch(tr);
  editor.commands.focus();
}

export function isRtl(editor: Editor): boolean {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).attrs.dir === 'rtl') return true;
  return false;
}

const NODE_TAGS: Record<string, string> = {
  paragraph: 'p', bulletList: 'ul', orderedList: 'ol', listItem: 'li', blockquote: 'blockquote', codeBlock: 'pre',
  table: 'table', tableRow: 'tr', tableCell: 'td', tableHeader: 'th', image: 'img', horizontalRule: 'hr',
};
const MARK_TAGS: Record<string, string> = {
  bold: 'strong', italic: 'em', underline: 'u', strike: 's', link: 'a', superscript: 'sup', subscript: 'sub', code: 'code', textStyle: 'span',
};

/** Where the cursor is, as Canvas's status bar shows it: "p » strong", "ul » li » p". */
export function elementPath(editor: Editor): string {
  const { $from } = editor.state.selection;
  const parts: string[] = [];
  for (let d = 1; d <= $from.depth; d++) {
    const node = $from.node(d);
    parts.push(node.type.name === 'heading' ? `h${node.attrs.level}` : (NODE_TAGS[node.type.name] ?? node.type.name));
  }
  const selected = 'node' in editor.state.selection ? (editor.state.selection as { node?: { type: { name: string } } }).node : undefined;
  if (selected) parts.push(NODE_TAGS[selected.type.name] ?? selected.type.name);
  for (const mark of $from.marks()) parts.push(MARK_TAGS[mark.type.name] ?? mark.type.name);
  return parts.join(' » ');
}

/** The HTML with each block on its own line, for the HTML view. */
export function prettyHtml(html: string): string {
  return html.replace(/(<\/(?:p|h[2-4]|li|ul|ol|blockquote|pre|tr|table|thead|tbody)>|<hr>|<br>)/g, '$1\n').replace(/(<(?:ul|ol|table|thead|tbody|tr)(?:\s[^>]*)?>)/g, '$1\n').trim();
}

export function htmlToText(html: string): string {
  const probe = document.createElement('div');
  probe.innerHTML = cleanEditorHtml(html);
  return probe.textContent ?? '';
}
