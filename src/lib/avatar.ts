// Which avatar_url Canvas sends is a person's photo, and which is only its placeholder (canvas-lms: AvatarHelper
// #avatar_url_for_user, User.default_avatar_fallback, FilesController#image_thumbnail): a person without a photo gets
// "/images/messages/avatar-50.png" with the school's address in front, a group "avatar-group-50.png", a thumbnail
// Canvas will not serve "/images/no_pic.gif", and with Gravatar on, a gravatar.com address whose d= is that placeholder.
// A photo is "/images/thumbnails/<id>/<uuid>" (or another host's address). See docs/canvas-quirks.md.

const PLACEHOLDER = /\/images\/(?:messages\/avatar(?:-group)?(?:-\d+)?\.png|no_pic\.gif|dotted_pic\.png)$/i;

/**
 * The address of a person's photo, or null when Canvas has none (its placeholder, nothing, or no address that can be
 * read). `base` is the Canvas address, for one sent without a host. A Gravatar address is asked to answer "not found"
 * instead of sending its placeholder, so a missing photo fails to load and the initials show (see PersonAvatar).
 */
export function avatarPhoto(url: string | null | undefined, base?: string | null): string | null {
  if (!url?.trim()) return null;
  let at: URL;
  try {
    at = new URL(url.trim(), base || undefined);
  } catch {
    return null;
  }
  if (at.protocol !== 'https:' && at.protocol !== 'http:') return null;
  if (PLACEHOLDER.test(at.pathname)) return null;
  if (/(^|\.)gravatar\.com$/i.test(at.hostname)) {
    at.searchParams.set('d', '404');
    return at.href;
  }
  return at.href;
}

/** The two first letters of a name's first two words: "Ana María Pérez" → "AM". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0]?.toUpperCase() ?? '')
    .join('');
}
