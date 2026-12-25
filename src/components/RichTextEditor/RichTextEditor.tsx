// The text-entry editor, with the tools of Canvas's Rich Content Editor: block formats (paragraph, headings 2–4,
// preformatted), font size, bold/italic/underline/strikethrough, text and highlight color, superscript/subscript,
// alignment, bulleted and numbered lists with their marker styles, indent/outdent, left-to-right / right-to-left,
// links, images (upload or address), documents (upload), equations (LaTeX, drawn by Canvas as images), tables,
// horizontal line, clear formatting, undo/redo, an HTML view, the element path, a word count and the keyboard shortcuts.
// Built on Tiptap (ProseMirror); loaded only when the editor opens. Its HTML goes through cleanEditorHtml() on the way out.
// Not here (Canvas-only): recording media, apps (LTI tools), links to course content, the accessibility checker.
import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { BackgroundColor, Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { TextAlign } from '@tiptap/extension-text-align';
import { Subscript } from '@tiptap/extension-subscript';
import { Superscript } from '@tiptap/extension-superscript';
import { TableKit } from '@tiptap/extension-table';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import type { UploadedFile } from '../../api/client';
import { cleanEditorHtml, countWords } from '../../lib/editorHtml';
import { isSendKey } from '../../lib/sendKey';
import { t } from '../../i18n';
import { useIsDark } from '../../context/ThemeContext';
import { UiIcon } from '../icons';
import { BlockExtras, CanvasImage, CanvasMention } from './extensions';
import { type MenuId, shortcuts } from './options';
import { elementPath, htmlToText, prettyHtml } from './editorState';
import { Menu } from './controls';
import { TableBar, Toolbar } from './Toolbar';

// In dark mode the page you write on can be white with black text instead (the switch next to the word count).
const LIGHT_PAGE_KEY = 'courseline.editor-light-page';
function savedLightPage(): boolean {
  try {
    return localStorage.getItem(LIGHT_PAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/** The editor's HTML. The empty paragraph Tiptap keeps after a last table, list or heading (so you can type below it) is not sent. */
const written = (ed: Editor) => (ed.isEmpty ? '' : ed.getHTML().replace(/(<p><\/p>)+$/, ''));

interface RichTextEditorProps {
  /** The HTML to start with. Pass '' later to clear the editor. */
  value: string;
  onChange: (html: string) => void;
  /** The HTML it starts with, as the editor itself writes it. */
  onReady?: (html: string) => void;
  /** Where the text is sent to people: Shift+Enter does this. Without it, Shift+Enter is a line break. */
  onSend?: () => void;
  ariaLabel: string;
  placeholder?: string;
  /** Canvas's address: equations are drawn there, and uploaded files are linked there. */
  baseUrl: string | null;
  /** Your Canvas user id, for the address of an uploaded image or document. */
  userId: number | string | null;
  /** Uploads an image or document into your Canvas files. Without it, only images by address. */
  upload?: (file: File) => Promise<UploadedFile>;
}

export function RichTextEditor({ value, onChange, onReady, onSend, ariaLabel, placeholder, baseUrl, userId, upload }: RichTextEditorProps) {
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [htmlMode, setHtmlMode] = useState(false);
  const [rawHtml, setRawHtml] = useState('');
  const dark = useIsDark();
  const [lightPage, setLightPage] = useState(savedLightPage);
  const toggleLightPage = () => {
    const next = !lightPage;
    setLightPage(next);
    try {
      if (next) localStorage.setItem(LIGHT_PAGE_KEY, '1');
      else localStorage.removeItem(LIGHT_PAGE_KEY);
    } catch {
      /* not remembered; still switched for now */
    }
  };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;
  const sendKey = (e: KeyboardEvent) => {
    if (!onSendRef.current || !isSendKey(e)) return false;
    e.preventDefault();
    onSendRef.current();
    return true;
  };

  const editor = useEditor({
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['mailto'], HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } },
      }),
      TextStyle,
      Color,
      BackgroundColor,
      FontSize,
      Subscript,
      Superscript,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TableKit.configure({ table: { resizable: false } }),
      CanvasImage.configure({ inline: true }),
      CharacterCount,
      Placeholder.configure({ placeholder: placeholder ?? '' }),
      BlockExtras,
      CanvasMention,
    ],
    content: value,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': ariaLabel,
        class: 'canvas-html rce-content min-h-full max-w-none px-6 py-4 outline-none',
      },
      // Before the editor's own handling, which on an iPad turns Shift+Enter into Enter.
      handleDOMEvents: { keydown: (_view, e) => sendKey(e) },
      handleKeyDown: (_view, e) => {
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
          setMenu('link');
          return true;
        }
        return false;
      },
    },
    onCreate: ({ editor: ed }) => onReady?.(written(ed)),
    onUpdate: ({ editor: ed }) => onChangeRef.current(written(ed)),
  });

  // Cleared from outside (after a submit).
  useEffect(() => {
    if (editor && value === '' && !editor.isEmpty) editor.commands.clearContent();
  }, [editor, value]);

  if (!editor) return null;

  const toggleHtml = () => {
    if (htmlMode) {
      editor.commands.setContent(cleanEditorHtml(rawHtml), { emitUpdate: true });
      setHtmlMode(false);
    } else {
      setRawHtml(prettyHtml(editor.getHTML()));
      setMenu(null);
      setHtmlMode(true);
    }
  };

  const words = htmlMode ? countWords(htmlToText(rawHtml)) : editor.storage.characterCount.words();

  return (
    // iOS is left to itself in here (lib/quietFocus.ts).
    <div data-own-focus="" className="flex h-full min-h-0 flex-col">
      {!htmlMode && <Toolbar editor={editor} menu={menu} setMenu={setMenu} baseUrl={baseUrl} userId={userId} upload={upload} />}
      {!htmlMode && editor.isActive('table') && <TableBar editor={editor} />}
      <div className={`min-h-0 flex-1 overflow-y-auto ${dark && lightPage ? 'force-light bg-white text-neutral-900' : 'bg-surface'}`}>
        {htmlMode ? (
          <textarea
            aria-label={t('HTML editor')}
            spellCheck={false}
            value={rawHtml}
            onKeyDown={(e) => void sendKey(e.nativeEvent)}
            onChange={(e) => {
              setRawHtml(e.target.value);
              onChange(cleanEditorHtml(e.target.value));
            }}
            className="h-full w-full resize-none bg-transparent px-6 py-4 font-mono text-xs outline-none"
          />
        ) : (
          <EditorContent editor={editor} className="h-full" />
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-separator px-3 py-1 text-xs text-muted">
        <span className="min-w-0 flex-1 truncate font-mono" aria-label={t('Element path')}>
          {htmlMode ? 'html' : elementPath(editor)}
        </span>
        <span aria-live="polite">{words === 1 ? t('1 word') : t('{n} words', { n: words })}</span>
        {dark && (
          <button
            type="button"
            onClick={toggleLightPage}
            aria-pressed={lightPage}
            title={t('Write on a white page with black text')}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-fill ${lightPage ? 'bg-fill-strong text-label' : ''}`}
          >
            <UiIcon name="sun" className="h-3.5 w-3.5" />
            {t('White page')}
          </button>
        )}
        <Menu id="shortcuts" menu={menu} setMenu={setMenu} title={t('Keyboard shortcuts')} label={<UiIcon name="keyboard" />} align="right" up>
          <table className="text-xs">
            <tbody>
              {shortcuts(!!onSend).map(([keys, what]) => (
                <tr key={keys}>
                  <td className="whitespace-nowrap py-0.5 pr-4 font-mono">{keys}</td>
                  <td className="py-0.5">{t(what)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Menu>
        <button
          type="button"
          onClick={toggleHtml}
          aria-pressed={htmlMode}
          title={htmlMode ? t('Back to the rich text editor') : t('Edit the HTML')}
          className={`inline-flex items-center rounded px-1.5 py-0.5 hover:bg-fill ${htmlMode ? 'bg-fill-strong text-label' : ''}`}
        >
          <UiIcon name="code" />
        </button>
      </div>
    </div>
  );
}
