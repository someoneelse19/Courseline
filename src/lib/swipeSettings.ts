// How two-finger trackpad swipes behave: the same for everyone, as the owner set them on their MacBook Air's trackpad
// (Dec 23, 2026). A finger on a screen moves things exactly as far as it goes, with the values in swipeMotion.ts.
// Settings once let students change these (`courseline.swipes`); what is saved there is no longer read.

export const TRACKPAD = {
  /** How far things move for what the trackpad says: 1 is as Chrome scrolls. */
  speed: 1,
  /** How far a row has to be swiped to stay open, in px. */
  openAt: 74,
  /** How far past its open buttons a long swipe does the first action, in px. */
  longAt: 80,
  /** Whether a long swipe left archives, as a finger's does. */
  longLeft: false,
  /** How far a message has to be swiped to answer it, in px. */
  replyAt: 56,
  /** How long fingers can rest before the swipe is over, in ms (a flick's end is known sooner: trackpadGlide.ts). */
  pause: 40,
  /** How long a let-go row takes to come to rest, about, in ms. */
  settle: 350,
  /** How much it swings past its place first: 0 not at all. */
  bounce: 0,
} as const;
