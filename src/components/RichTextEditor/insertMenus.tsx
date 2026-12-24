// The menus that hold a form: link, image, document, equation and table.
import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { UploadedFile } from '../../api/client';
import { equationImageHtml } from '../../lib/editorHtml';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import { EQUATION_SNIPPETS, type MenuId, mod } from './options';
import { Field, Form, Menu, NumberInput, PrimaryButton, SecondaryButton } from './controls';

type MenuProps = { editor: Editor; menu: MenuId | null; setMenu: (m: MenuId | null) => void };

export function LinkMenu({ editor, menu, setMenu }: MenuProps) {
  const [href, setHref] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const open = menu === 'link';
  const empty = editor.state.selection.empty;
  useEffect(() => {
    if (!open) return;
    setHref((editor.getAttributes('link').href as string | undefined) ?? '');
    setText('');
    setError('');
  }, [open, editor]);
  const apply = () => {
    let url = href.trim();
    if (!url) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    if (!/^(https?:|mailto:)/i.test(url)) {
      setError(t('Links must start with https://, http:// or mailto:'));
      return;
    }
    const c = editor.chain().focus();
    if (editor.isActive('link')) c.extendMarkRange('link').setLink({ href: url }).run();
    else if (empty) c.insertContent({ type: 'text', text: text.trim() || url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
    else c.setLink({ href: url }).run();
    setMenu(null);
  };
  return (
    <Menu id="link" menu={menu} setMenu={setMenu} title={`${t('Link')} (${mod}+K)`} label={<UiIcon name="link" />} active={editor.isActive('link')} panel>
      <Form onSubmit={apply}>
        {empty && !editor.isActive('link') && <Field label={t('Text')} value={text} onChange={setText} />}
        <Field label={t('Address')} value={href} onChange={setHref} placeholder="https://…" autoFocus />
        {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          {editor.isActive('link') && (
            <SecondaryButton
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                setMenu(null);
              }}
            >
              {t('Remove link')}
            </SecondaryButton>
          )}
          <PrimaryButton>{editor.isActive('link') ? t('Update link') : t('Add link')}</PrimaryButton>
        </div>
      </Form>
    </Menu>
  );
}

type UploadMenuProps = MenuProps & { baseUrl: string | null; userId: number | string | null; upload?: (file: File) => Promise<UploadedFile> };

/** The address an uploaded file is embedded or linked at, as Canvas's editor writes it (the verifier lets anyone open it). */
function fileAddress(baseUrl: string | null, userId: number | string | null, file: UploadedFile, preview: boolean): string {
  if (baseUrl && userId != null && file.uuid) {
    return `${baseUrl.replace(/\/+$/, '')}/users/${userId}/files/${file.id}${preview ? '/preview' : ''}?verifier=${encodeURIComponent(file.uuid)}${preview ? '' : '&wrap=1'}`;
  }
  return file.url ?? '';
}

export function ImageMenu({ editor, menu, setMenu, baseUrl, userId, upload }: UploadMenuProps) {
  const [src, setSrc] = useState('');
  const [alt, setAlt] = useState('');
  const [decorative, setDecorative] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = menu === 'image';
  useEffect(() => {
    if (!open) return;
    setSrc('');
    setAlt('');
    setDecorative(false);
    setFile(null);
    setError('');
  }, [open]);
  const apply = async () => {
    setError('');
    if (!decorative && !alt.trim()) {
      setError(t('Describe the image for people who cannot see it, or mark it decorative.'));
      return;
    }
    let address = src.trim();
    if (file && upload) {
      setBusy(true);
      try {
        address = fileAddress(baseUrl, userId, await upload(file), true);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('Upload failed'));
        return;
      } finally {
        setBusy(false);
      }
    }
    if (!/^https?:\/\//i.test(address)) {
      setError(t('Choose an image, or give an address starting with https://'));
      return;
    }
    editor.chain().focus().setImage({ src: address, alt: decorative ? '' : alt.trim() }).run();
    setMenu(null);
  };
  return (
    <Menu id="image" menu={menu} setMenu={setMenu} title={t('Image')} label={<UiIcon name="image" />} panel>
      <Form onSubmit={apply}>
        {upload && (
          <label className="block text-xs">
            <span className="mb-1 block text-muted">{t('Upload an image')}</span>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
          </label>
        )}
        {!file && <Field label={upload ? t('…or its address') : t('Address')} value={src} onChange={setSrc} placeholder="https://…" />}
        <Field label={t('Alt text')} value={alt} onChange={setAlt} disabled={decorative} />
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={decorative} onChange={(e) => setDecorative(e.target.checked)} />
          {t('Decorative image (no alt text)')}
        </label>
        {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
        <PrimaryButton disabled={busy}>{busy ? t('Uploading…') : t('Insert image')}</PrimaryButton>
      </Form>
    </Menu>
  );
}

export function DocumentMenu({ editor, menu, setMenu, baseUrl, userId, upload }: UploadMenuProps) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = menu === 'document';
  useEffect(() => {
    if (open) {
      setFile(null);
      setError('');
    }
  }, [open]);
  const apply = async () => {
    if (!file || !upload) return;
    setBusy(true);
    setError('');
    try {
      const uploaded = await upload(file);
      const href = fileAddress(baseUrl, userId, uploaded, false);
      const name = uploaded.display_name ?? file.name;
      editor.chain().focus().insertContent({ type: 'text', text: name, marks: [{ type: 'link', attrs: { href } }] }).insertContent(' ').run();
      setMenu(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Upload failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Menu id="document" menu={menu} setMenu={setMenu} title={t('Document')} label={<UiIcon name="fileText" />} panel>
      <Form onSubmit={apply}>
        <label className="block text-xs">
          <span className="mb-1 block text-muted">{t('Upload a document to link to')}</span>
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
        </label>
        {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
        <PrimaryButton disabled={busy || !file}>{busy ? t('Uploading…') : t('Insert link')}</PrimaryButton>
      </Form>
    </Menu>
  );
}

export function EquationMenu({ editor, menu, setMenu, baseUrl }: MenuProps & { baseUrl: string }) {
  const [latex, setLatex] = useState('');
  const [preview, setPreview] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const open = menu === 'equation';
  // An equation that is selected opens for editing.
  const selected = editor.isActive('image') ? ((editor.getAttributes('image')['data-equation-content'] as string | null) ?? null) : null;
  useEffect(() => {
    if (open) setLatex(selected ?? '');
  }, [open, selected]);
  // Canvas draws the preview; wait for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => setPreview(latex.trim()), 400);
    return () => clearTimeout(timer);
  }, [latex]);
  const insert = (snippet: string) => {
    const el = box.current;
    const at = el?.selectionStart ?? latex.length;
    const end = el?.selectionEnd ?? at;
    setLatex(latex.slice(0, at) + snippet + latex.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + snippet.length, at + snippet.length);
    });
  };
  const apply = () => {
    if (!latex.trim()) return;
    editor.chain().focus().insertContent(equationImageHtml(latex.trim(), baseUrl)).run();
    setMenu(null);
  };
  return (
    <Menu id="equation" menu={menu} setMenu={setMenu} title={t('Equation')} label={<span className="font-serif italic">√x</span>} active={!!selected} panel wide>
      <Form onSubmit={apply}>
        <div className="flex flex-wrap gap-1">
          {EQUATION_SNIPPETS.map((s) => (
            <button key={s} type="button" onClick={() => insert(s)} className="rounded border border-transparent bg-fill px-1.5 py-0.5 font-mono text-[11px] hover:bg-fill-strong">
              {s}
            </button>
          ))}
        </div>
        <label className="block text-xs">
          <span className="mb-1 block text-muted">{t('LaTeX')}</span>
          <textarea
            ref={box}
            autoFocus
            rows={3}
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            className="w-full rounded-md border border-control bg-surface px-2 py-1 font-mono text-xs"
          />
        </label>
        <div className="flex min-h-12 items-center justify-center rounded-md border border-dashed border-control bg-white p-2">
          {preview ? (
            <img src={`${baseUrl.replace(/\/+$/, '')}/equation_images/${encodeURIComponent(encodeURIComponent(preview))}?scale=1`} alt={preview} className="max-w-full" />
          ) : (
            <span className="text-xs text-faint">{t('Preview')}</span>
          )}
        </div>
        <PrimaryButton disabled={!latex.trim()}>{selected ? t('Update equation') : t('Insert equation')}</PrimaryButton>
      </Form>
    </Menu>
  );
}

export function TableMenu({ editor, menu, setMenu }: MenuProps) {
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [header, setHeader] = useState(true);
  return (
    <Menu id="table" menu={menu} setMenu={setMenu} title={t('Table')} label={<UiIcon name="table" />} active={editor.isActive('table')} panel>
      <Form
        onSubmit={() => {
          editor.chain().focus().insertTable({ rows, cols, withHeaderRow: header }).run();
          setMenu(null);
        }}
      >
        <div className="flex gap-2">
          <NumberInput label={t('Rows')} value={rows} onChange={setRows} />
          <NumberInput label={t('Columns')} value={cols} onChange={setCols} />
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={header} onChange={(e) => setHeader(e.target.checked)} />
          {t('Header row')}
        </label>
        <PrimaryButton>{t('Insert table')}</PrimaryButton>
      </Form>
    </Menu>
  );
}
