import { useRef, type KeyboardEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { t } from '../i18n';
import { questionOpened } from '../lib/openQuestion';
import { Overlay, OverlayPanel } from './Overlay';
import { buttonClass } from './ui';

// The app's one question before something is deleted, given up or discarded, in place of the browser's own box. It is
// asked from code and answers with a promise, so it needs nothing in the page that asks:
//
//   if (!(await ask({ text: t('Delete this reply? This cannot be undone.'), action: t('Delete') }))) return;

interface Asked {
  /** The whole question, naming what goes and whether it can come back. */
  text: string;
  /** What the main button does ("Delete"); it is the title too. */
  action: string;
  /** What the other button says, where "Cancel" could be taken for the action. */
  cancel?: string;
  /** Nothing is lost by it (a reservation): the accent color, not red. */
  safe?: boolean;
}

/** Asks, over everything on screen. True for the main button; Cancel, Close, Escape and a click outside are a no. */
export async function ask({ text, action, cancel, safe }: Asked): Promise<boolean> {
  return !!(await open<true>({ title: action, text, cancel, choices: [{ value: true, label: action }], safe }));
}

/** The same with more than one way to go on (which events of a series). Null for none. */
export const askWhich = <T extends string>(asked: { title: string; text: string; choices: { value: T; label: string }[] }) => open<T>(asked);

/** Runs `leave`, first asking when something was typed; at once when nothing was. */
export function discardFirst(typed: boolean, leave: () => void) {
  if (!typed) return leave();
  void ask({ text: t('Discard what you typed?'), action: t('Discard'), cancel: t('Keep working') }).then((yes) => yes && leave());
}

interface Shown<T> {
  title: string;
  text: string;
  cancel?: string;
  choices: { value: T; label: string }[];
  safe?: boolean;
}

// A root of its own, not a piece of the page, so what is typed or pressed in it is not in there. Nothing takes it away
// with the page then: leaving the page is a no. Going back is one at once (popstate), before the other screen has loaded;
// TrailProvider calls dropQuestion for every other change of address, and at signing out.
function open<T>(shown: Shown<T>): Promise<T | null> {
  return new Promise((resolve) => {
    const root = createRoot(document.createElement('div'));
    const answer = (value: T | null) => {
      answered();
      root.unmount(); // first: the focus is back where it was when the page goes on
      resolve(value);
    };
    const answered = questionOpened(() => answer(null));
    root.render(<Question {...shown} onAnswer={answer} />);
  });
}

function Question<T>({ title, text, cancel, choices, safe, onAnswer }: Shown<T> & { onAnswer: (value: T | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const no = () => onAnswer(null);
  // Tab stays in it, as it did in the browser's own box.
  const keepFocus = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const buttons = [...box.current!.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
  };
  const kind = safe ? 'primary' : 'danger';
  return (
    <Overlay onClose={no} label={title} describedBy="question-text" alert>
      <div ref={box} onKeyDown={keepFocus} className="mx-auto max-w-md">
        <OverlayPanel title={title} onClose={no} bodyClassName="space-y-4 p-4 text-sm">
          <p id="question-text" className="[overflow-wrap:anywhere]">
            {text}
          </p>
          <div className={choices.length > 1 ? 'flex flex-col gap-2' : 'flex flex-wrap justify-end gap-2'}>
            {/* With the focus, so that Enter alone deletes nothing. */}
            <button type="button" autoFocus onClick={no} className={`${buttonClass('secondary')} ${choices.length > 1 ? 'order-last' : ''}`}>
              {cancel ?? t('Cancel')}
            </button>
            {choices.map((c) => (
              <button key={c.label} type="button" onClick={() => onAnswer(c.value)} className={buttonClass(kind)}>
                {c.label}
              </button>
            ))}
          </div>
        </OverlayPanel>
      </div>
    </Overlay>
  );
}
