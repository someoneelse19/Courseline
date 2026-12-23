// How two-finger trackpad swipes behave: the same for everyone, as the owner set them on their MacBook Air's trackpad
// (Dec 23, 2026). A finger on a screen moves things exactly as far as it goes; both settle and open as in swipeMotion.ts.
// Settings once let students change these (`courseline.swipes`); what is saved there is no longer read.

export const TRACKPAD = {
  /** How far things move for what the trackpad says: 1 is as Chrome scrolls. */
  speed: 1,
  /** How far past its open buttons a long swipe does the first action, in px. */
  longAt: 80,
  /** Whether a long swipe left archives, as a finger's does. */
  longLeft: false,
  /** How far a message has to be swiped to answer it, in px. */
  replyAt: 56,
  /** How long fingers can rest before the swipe is over, in ms (a flick's end is known sooner: trackpadGlide.ts). */
  pause: 40,
} as const;
