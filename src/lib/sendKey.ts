// Shift+Enter sends, in every box whose text goes to people (MessageInput, and the text editor where its button sends);
// Enter alone is a new line.
//
// It has to be a Shift key that is really held down. An iPhone or iPad says shiftKey = true for the Return key of its
// own keyboard also when it is only about to write a capital by itself (after a period, on an empty line), and nothing in the
// event tells the two apart (w3c/editing#542): going by shiftKey would send half a message. Its keyboard on the screen
// reports no keydown for Shift; a real keyboard, on an iPad too, does.

let shiftHeld = false;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Shift') shiftHeld = true;
      else if (!e.shiftKey) shiftHeld = false; // its keyup went somewhere else
    },
    true,
  );
  window.addEventListener('keyup', (e) => e.key === 'Shift' && (shiftHeld = false), true);
  window.addEventListener('blur', () => (shiftHeld = false));
}

/** Whether this keydown asks to send: Shift+Enter with a real Shift, and not the Enter that ends an input method's word. */
export function isSendKey(e: KeyboardEvent): boolean {
  if (e.key !== 'Enter' || !e.shiftKey || !shiftHeld || e.ctrlKey || e.altKey || e.metaKey) return false;
  return !e.isComposing && e.keyCode !== 229; // Safari ends the word first, and gives that Enter 229
}

/** The title of a button that Shift+Enter presses too. The keys are called the same in every language here. */
export const withSendKey = (label: string) => `${label} (Shift+Enter)`;
