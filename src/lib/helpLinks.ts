// Settings → More in Canvas: where an entry of the school's Help menu goes from Courseline.

/** Canvas's "Ask your instructor a question": a message to a teacher, which Courseline writes itself. */
const ASK_TEACHER = '#teacher_feedback';

/**
 * `to`: a Courseline screen; `href`: a page outside Courseline (a web address, or one inside Canvas made whole). null:
 * an action only Canvas's own page can do (`#create_ticket`, Report a problem), or an address that is not a link.
 */
export function helpTarget(url: string, baseUrl: string): { to: string } | { href: string } | null {
  const u = url.trim();
  if (u === ASK_TEACHER) return { to: '/messages/new' };
  if (u.startsWith('#')) return null;
  if (u.startsWith('/') && !u.startsWith('//')) return { href: `${baseUrl}${u}` };
  return /^(https?:|mailto:)/i.test(u) ? { href: u } : null;
}
