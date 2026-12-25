// What a 401 from Canvas says about the token. Canvas answers 401 to a token it does not take, but also to dozens of
// things a student may not do or see, so a 401 alone is no reason to sign anyone out. Read in canvas-lms (Apr 30, 2026):
//
// - A token it does not take: `Invalid access token.`, `Expired access token.` or `Revoked access token.` in `errors`
//   (ApplicationController#api_error_json). Never translated. There is a WWW-Authenticate header too, but a page
//   cannot read it: Canvas does not expose it to other sites, and our proxy does not pass it on.
// - Known, but not allowed: `"status": "unauthorized"` (render_json_unauthorized, RequestError#error_json) or
//   `"unverified"` (an email address still to confirm). The message beside it is in the student's language ("usuario no
//   autorizado para realizar esta acción"), so it is not to be looked at.
// - A good token without the scope for this: `Insufficient scopes on access token.`
// - Everything else is unclear: `"unauthenticated"`, which paths that do not read tokens say too, only a `message`, an
//   `error_code`, plain text, a web page.

/** 'rejected': the token is no good. 'known': Canvas knows who asks. 'unclear': JSON that says neither. 'other': not Canvas's API talking. */
export type TokenVerdict = 'rejected' | 'known' | 'unclear' | 'other';

/** Reads the body of a 401. */
export function tokenVerdict(body: string): TokenVerdict {
  let answer: { status?: unknown; errors?: unknown } | null;
  try {
    answer = JSON.parse(body);
  } catch {
    return 'other';
  }
  if (!answer || typeof answer !== 'object') return 'other';
  const messages = Array.isArray(answer.errors) ? answer.errors.map((e) => String(e?.message ?? '')) : [];
  if (messages.some((m) => /^(invalid|expired|revoked) access token\.?$/i.test(m.trim()))) return 'rejected';
  if (answer.status === 'unauthorized' || answer.status === 'unverified') return 'known';
  if (messages.some((m) => /^insufficient scopes/i.test(m))) return 'known';
  return 'unclear';
}
