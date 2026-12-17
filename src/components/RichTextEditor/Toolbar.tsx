import type { Editor } from '@tiptap/core';
import type { UploadedFile } from '../../api/client';
import { t } from '../../i18n';
import { UiIcon, type UiIconName } from '../icons';
import { BLOCK_TYPES } from './extensions';
import { BULLET_STYLES, FONT_SIZES, type MenuId, mod, NUMBER_STYLES } from './options';
import { changeIndent, isRtl } from './editorState';
import { ALIGN_ICONS, Btn, Caret, ColorMenu, Menu, MenuItem, Sep, SplitMenu } from './controls';
import { DocumentMenu, EquationMenu, ImageMenu, LinkMenu, TableMenu } from './insertMenus';

export function Toolbar({
  editor,
  menu,
  setMenu,
  baseUrl,
  userId,
  upload,
}: {
  editor: Editor;
  menu: MenuId | null;
  setMenu: (m: MenuId | null) => void;
  baseUrl: string | null;
  userId: number | string | null;
  upload?: (file: File) => Promise<UploadedFile>;
}) {
  const chain = () => editor.chain().focus();
  const block = editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
      ? 'h3'
      : editor.isActive('heading', { level: 4 })
        ? 'h4'
        : editor.isActive('codeBlock')
          ? 'pre'
          : 'p';
  const blockNames: Record<string, string> = { p: 'Paragraph', h2: 'Heading 2', h3: 'Heading 3', h4: 'Heading 4', pre: 'Preformatted' };
  const setBlock = (b: string) => {
    if (b === 'p') chain().setParagraph().run();
    else if (b === 'pre') chain().setCodeBlock().run();
    else chain().setHeading({ level: Number(b.slice(1)) as 2 | 3 | 4 }).run();
    setMenu(null);
  };
  const fontSize = (editor.getAttributes('textStyle').fontSize as string | undefined) ?? '12pt';
  const align = (['center', 'right', 'justify'] as const).find((a) => editor.isActive({ textAlign: a })) ?? 'left';
  const alignIcon = ALIGN_ICONS[align];

  const setList = (kind: 'bulletList' | 'orderedList', style: string | null) => {
    const c = chain();
    if (!editor.isActive(kind)) (kind === 'bulletList' ? c.toggleBulletList() : c.toggleOrderedList());
    c.updateAttributes(kind, { listStyleType: style }).run();
    setMenu(null);
  };
  const setDir = (dir: 'ltr' | 'rtl') => {
    const c = chain();
    for (const type of BLOCK_TYPES) c.updateAttributes(type, { dir: dir === 'ltr' ? null : 'rtl' });
    c.run();
  };

  return (
    <div role="toolbar" aria-label={t('Text formatting')} className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-separator bg-fill px-2 py-1">
      <Menu id="block" menu={menu} setMenu={setMenu} title={t('Blocks')} label={<span className="inline-flex w-24 items-center justify-between gap-1">{t(blockNames[block])}<Caret /></span>}>
        {Object.entries(blockNames).map(([b, name]) => (
          <MenuItem key={b} active={b === block} onClick={() => setBlock(b)}>
            <span className={b === 'p' ? '' : b === 'pre' ? 'font-mono' : `font-semibold ${b === 'h2' ? 'text-lg' : b === 'h3' ? 'text-base' : ''}`}>{t(name)}</span>
          </MenuItem>
        ))}
      </Menu>
      <Menu id="size" menu={menu} setMenu={setMenu} title={t('Font size')} label={<span className="inline-flex w-12 items-center justify-between gap-1">{fontSize}<Caret /></span>}>
        {FONT_SIZES.map((size) => (
          <MenuItem
            key={size}
            active={size === fontSize}
            onClick={() => {
              (size === '12pt' ? chain().unsetFontSize() : chain().setFontSize(size)).run();
              setMenu(null);
            }}
          >
            {size}
          </MenuItem>
        ))}
      </Menu>
      <Sep />
      <Btn title={`${t('Bold')} (${mod}+B)`} active={editor.isActive('bold')} onClick={() => chain().toggleBold().run()}>
        <b>B</b>
      </Btn>
      <Btn title={`${t('Italic')} (${mod}+I)`} active={editor.isActive('italic')} onClick={() => chain().toggleItalic().run()}>
        <i className="font-serif">I</i>
      </Btn>
      <Btn title={`${t('Underline')} (${mod}+U)`} active={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()}>
        <u>U</u>
      </Btn>
      <Btn title={t('Strikethrough')} active={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()}>
        <s>S</s>
      </Btn>
      <ColorMenu id="color" menu={menu} setMenu={setMenu} title={t('Text color')} current={editor.getAttributes('textStyle').color} onPick={(c) => (c ? chain().setColor(c) : chain().unsetColor()).run()}>
        <span className="font-semibold">A</span>
      </ColorMenu>
      <ColorMenu
        id="highlight"
        menu={menu}
        setMenu={setMenu}
        title={t('Background color')}
        current={editor.getAttributes('textStyle').backgroundColor}
        onPick={(c) => (c ? chain().setBackgroundColor(c) : chain().unsetBackgroundColor()).run()}
      >
        <span className="rounded-sm bg-yellow-200 px-0.5 font-semibold text-neutral-900">A</span>
      </ColorMenu>
      <Btn title={t('Superscript')} active={editor.isActive('superscript')} onClick={() => chain().toggleSuperscript().run()}>
        x<sup>2</sup>
      </Btn>
      <Btn title={t('Subscript')} active={editor.isActive('subscript')} onClick={() => chain().toggleSubscript().run()}>
        x<sub>2</sub>
      </Btn>
      <Btn title={t('Code')} active={editor.isActive('code')} onClick={() => chain().toggleCode().run()}>
        <span className="font-mono text-xs">{'<>'}</span>
      </Btn>
      <Sep />
      <LinkMenu editor={editor} menu={menu} setMenu={setMenu} />
      <ImageMenu editor={editor} menu={menu} setMenu={setMenu} baseUrl={baseUrl} userId={userId} upload={upload} />
      {upload && <DocumentMenu editor={editor} menu={menu} setMenu={setMenu} baseUrl={baseUrl} userId={userId} upload={upload} />}
      {baseUrl && <EquationMenu editor={editor} menu={menu} setMenu={setMenu} baseUrl={baseUrl} />}
      <Sep />
      <Menu id="align" menu={menu} setMenu={setMenu} title={t('Align')} label={<span className="inline-flex items-center gap-0.5"><UiIcon name={alignIcon} /><Caret /></span>}>
        {(
          [
            ['left', ALIGN_ICONS.left, 'Align left'],
            ['center', ALIGN_ICONS.center, 'Align center'],
            ['right', ALIGN_ICONS.right, 'Align right'],
            ['justify', ALIGN_ICONS.justify, 'Justify'],
          ] as const
        ).map(([a, icon, name]) => (
          <MenuItem
            key={a}
            active={a === align}
            onClick={() => {
              (a === 'left' ? chain().unsetTextAlign() : chain().setTextAlign(a)).run();
              setMenu(null);
            }}
          >
            <UiIcon name={icon} className="mr-2 inline h-4 w-4 align-[-3px]" />
            {t(name)}
          </MenuItem>
        ))}
      </Menu>
      <SplitMenu
        id="bullets"
        menu={menu}
        setMenu={setMenu}
        title={t('Bulleted list')}
        active={editor.isActive('bulletList')}
        onMain={() => chain().toggleBulletList().run()}
        main={<UiIcon name="listBullet" />}
      >
        {BULLET_STYLES.map(([style, name]) => (
          <MenuItem key={name} active={editor.isActive('bulletList') && (editor.getAttributes('bulletList').listStyleType ?? null) === style} onClick={() => setList('bulletList', style)}>
            {t(name)}
          </MenuItem>
        ))}
      </SplitMenu>
      <SplitMenu
        id="numbers"
        menu={menu}
        setMenu={setMenu}
        title={t('Numbered list')}
        active={editor.isActive('orderedList')}
        onMain={() => chain().toggleOrderedList().run()}
        main={<UiIcon name="listNumber" />}
      >
        {NUMBER_STYLES.map(([style, name]) => (
          <MenuItem key={name} active={editor.isActive('orderedList') && (editor.getAttributes('orderedList').listStyleType ?? null) === style} onClick={() => setList('orderedList', style)}>
            {t(name)}
          </MenuItem>
        ))}
      </SplitMenu>
      <Btn title={t('Decrease indent')} onClick={() => changeIndent(editor, -1)}>
        <UiIcon name="indentLess" />
      </Btn>
      <Btn title={t('Increase indent')} onClick={() => changeIndent(editor, 1)}>
        <UiIcon name="indentMore" />
      </Btn>
      <Btn title={t('Left-to-right')} active={!isRtl(editor)} onClick={() => setDir('ltr')}>
        <span className="text-xs">LTR</span>
      </Btn>
      <Btn title={t('Right-to-left')} active={isRtl(editor)} onClick={() => setDir('rtl')}>
        <span className="text-xs">RTL</span>
      </Btn>
      <Sep />
      <Btn title={t('Quote')} active={editor.isActive('blockquote')} onClick={() => chain().toggleBlockquote().run()}>
        <UiIcon name="quote" />
      </Btn>
      <TableMenu editor={editor} menu={menu} setMenu={setMenu} />
      <Btn title={t('Horizontal line')} onClick={() => chain().setHorizontalRule().run()}>
        <UiIcon name="horizontalRule" />
      </Btn>
      <Btn title={t('Clear formatting')} onClick={() => chain().unsetAllMarks().clearNodes().run()}>
        <UiIcon name="clearFormat" />
      </Btn>
      <Sep />
      <Btn title={`${t('Undo')} (${mod}+Z)`} disabled={!editor.can().undo()} onClick={() => chain().undo().run()}>
        <UiIcon name="undo" />
      </Btn>
      <Btn title={`${t('Redo')} (${mod}+Shift+Z)`} disabled={!editor.can().redo()} onClick={() => chain().redo().run()}>
        <UiIcon name="redo" />
      </Btn>
    </div>
  );
}

/**
 * Shown while the cursor is in a table: rows, columns, the header row, merging and removing it, as icons (each named by
 * its tooltip and label), in groups like Canvas's table menu.
 */
export function TableBar({ editor }: { editor: Editor }) {
  const chain = () => editor.chain().focus();
  const groups: [UiIconName, string, () => boolean][][] = [
    [
      ['tableRowAbove', t('Row above'), () => chain().addRowBefore().run()],
      ['tableRowBelow', t('Row below'), () => chain().addRowAfter().run()],
      ['tableRowDelete', t('Delete row'), () => chain().deleteRow().run()],
    ],
    [
      ['tableColumnLeft', t('Column left'), () => chain().addColumnBefore().run()],
      ['tableColumnRight', t('Column right'), () => chain().addColumnAfter().run()],
      ['tableColumnDelete', t('Delete column'), () => chain().deleteColumn().run()],
    ],
    [
      ['tableHeader', t('Header row'), () => chain().toggleHeaderRow().run()],
      ['tableMerge', t('Merge or split cells'), () => chain().mergeOrSplit().run()],
    ],
    [['tableDelete', t('Delete table'), () => chain().deleteTable().run()]],
  ];
  return (
    <div role="toolbar" aria-label={t('Table')} className="flex shrink-0 flex-wrap items-center gap-0.5 border-b border-separator bg-fill px-2 py-1">
      <span className="mr-1 text-xs font-medium text-muted">{t('Table')}:</span>
      {groups.map((group, i) => (
        <span key={i} className="contents">
          {i > 0 && <Sep />}
          {group.map(([icon, name, run]) => (
            <Btn key={icon} title={name} onClick={run}>
              <UiIcon name={icon} className="h-4 w-4" />
            </Btn>
          ))}
        </span>
      ))}
    </div>
  );
}
