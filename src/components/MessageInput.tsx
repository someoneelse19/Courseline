import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../i18n';
import { insertMention, mentionAt, type Mentionable } from '../lib/mentions';
import { RIDES } from '../lib/quietFocus';
import { isSendKey } from '../lib/sendKey';
import { useSmallPhone } from '../hooks/usePhone';
import { FloatingBox } from './Menu';

/** Naming people with @ in the box: who matches what is typed, and who was picked so far. */
export interface MentionSupport {
  /** The term after the @ (null: nothing being typed); the caller looks people up by it. */
  onTerm: (term: string | null) => void;
  people: readonly Mentionable[];
  picked: readonly Mentionable[];
  onPick: (person: Mentionable) => void;
}

/** A textarea that sends on Shift+Enter (`lib/sendKey.ts`; Enter is a new line) and grows with its text. With `mentions`, typing @ lists people to name. */
export function MessageInput({
  value,
  onChange,
  onSend,
  disabled,
  label,
  hint,
  focusOn,
  mentions,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  label: string;
  /** Shorter words than `label` for the empty box on a narrow phone, where they would take two lines. */
  hint?: string;
  focusOn?: unknown;
  mentions?: MentionSupport;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const small = useSmallPhone();
  const listId = useId();
  const [typing, setTyping] = useState<{ start: number; term: string } | null>(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    // Where the box scrolls itself into view (hooks/useCardBox.ts), without the browser's jump to it.
    if (focusOn) ref.current?.focus({ preventScroll: !!ref.current.closest(`[${RIDES}]`) });
  }, [focusOn]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  const onTerm = mentions?.onTerm;
  const term = typing?.term ?? null;
  useEffect(() => {
    setActive(0);
    onTerm?.(term);
  }, [term, onTerm]);

  const people = typing && mentions ? mentions.people : [];
  const open = people.length > 0;
  const look = (text: string, caret: number) => mentions && setTyping(mentionAt(text, caret, mentions.picked));
  const pick = (person: Mentionable) => {
    const el = ref.current;
    if (!typing || !el) return;
    const next = insertMention(value, typing.start, el.selectionStart, person);
    mentions!.onPick(person);
    onChange(next.text);
    setTyping(null);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(next.caret, next.caret)); // once the new text is in the box
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : people.length - 1)) % people.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick(people[Math.min(active, people.length - 1)]);
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        setTyping(null);
        return;
      }
    }
    if (isSendKey(e.nativeEvent)) {
      e.preventDefault();
      onSend();
    }
  };
  return (
    <div className="relative min-w-0 flex-1">
      {open && (
        <FloatingBox id={listId} role="listbox" aria-label={t('People to mention')} className="absolute bottom-full left-0 z-20 mb-1 max-h-56 w-72 max-w-full origin-bottom-left overflow-y-auto py-1">
          {people.map((p, i) => (
            <div
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault(); // the box keeps the focus
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer truncate px-3 py-1.5 ${i === active ? 'bg-fill' : ''}`}
            >
              {p.name}
            </div>
          ))}
        </FloatingBox>
      )}
      <textarea
        ref={ref}
        rows={1}
        value={value}
        disabled={disabled}
        enterKeyHint="enter" // a phone's key says what it does: a new line
        aria-label={label}
        placeholder={(small && hint) || label}
        {...(mentions ? { 'aria-autocomplete': 'list' as const, 'aria-controls': open ? listId : undefined, 'aria-activedescendant': open ? `${listId}-${active}` : undefined } : {})}
        onChange={(e) => {
          onChange(e.target.value);
          look(e.target.value, e.target.selectionStart);
        }}
        onSelect={(e) => look(e.currentTarget.value, e.currentTarget.selectionStart)}
        onBlur={() => setTyping(null)}
        onKeyDown={onKeyDown}
        className="block max-h-40 min-h-[2.5rem] w-full resize-none rounded-2xl border border-control bg-surface px-3.5 py-2 text-sm"
      />
    </div>
  );
}
