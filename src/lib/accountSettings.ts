// Pure helpers for the Canvas account settings (Settings → Account): languages, which token is Courseline's, the
// automatic reply's dates.

import type { CanvasToken, InboxSettings } from '../api/types';
import { dateKey } from './calendar';

/** The languages Canvas has, by its own codes. */
const CANVAS_LOCALES = [
  'ar', 'ca', 'cy', 'da', 'de', 'el', 'en', 'en-AU', 'en-CA', 'en-GB', 'es', 'es-ES', 'fa', 'fi', 'fr', 'fr-CA', 'ga', 'he', 'hi', 'ht', 'hu', 'hy', 'id', 'is', 'it', 'ja',
  'ko', 'mi', 'ms', 'nb', 'nl', 'nn', 'pl', 'pt', 'pt-BR', 'ro', 'ru', 'sl', 'sv', 'th', 'tr', 'uk', 'vi', 'zh-Hans', 'zh-Hant',
];

/** A language's name in the language itself ("español"); its code when the browser can't say (Canvas has codes of its own). */
export function localeName(code: string): string {
  try {
    return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The languages to choose from, by name; `current` is among them even when it is not a usual one. */
export function canvasLocales(current: string | null): { code: string; name: string }[] {
  const codes = current && !CANVAS_LOCALES.includes(current) ? [...CANVAS_LOCALES, current] : CANVAS_LOCALES;
  return codes.map((code) => ({ code, name: localeName(code) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The time zones to choose from; `current` first when the browser does not know it (Canvas may say "Madrid"). */
export function timeZones(current: string | null): string[] {
  const known = (Intl as { supportedValuesOf?: (what: 'timeZone') => string[] }).supportedValuesOf?.('timeZone') ?? []; // newer than this project's TypeScript lib
  return current && !known.includes(current) ? [current, ...known] : known;
}

export const computerTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whether a listed token may be the one in use: Canvas shows only its first characters, after the "1234~" some have. */
export function isTokenInUse(token: Pick<CanvasToken, 'visible_token'>, inUse: string | null | undefined): boolean {
  const hint = (token.visible_token ?? '').replace(/\.+$/, '');
  if (!hint || !inUse) return false;
  return inUse.startsWith(hint) || (inUse.split('~').pop() ?? '').startsWith(hint);
}

/** What Canvas takes for a signature, and for the automatic reply's subject and message. */
export const INBOX_TEXT_MAX = 255;

/** The inbox settings as the form edits them: days instead of date-times. */
export interface InboxForm {
  useSignature: boolean;
  signature: string;
  useReply: boolean;
  first: string;
  last: string;
  subject: string;
  message: string;
}

export function toInboxForm(s: InboxSettings): InboxForm {
  const day = (iso: string | null) => (iso ? dateKey(new Date(iso)) : '');
  return {
    useSignature: s.useSignature,
    signature: s.signature ?? '',
    useReply: s.useOutOfOffice,
    first: day(s.outOfOfficeFirstDate),
    last: day(s.outOfOfficeLastDate),
    subject: s.outOfOfficeSubject ?? '',
    message: s.outOfOfficeMessage ?? '',
  };
}

/** The first day from its start, the last to its end, on this computer's clock. */
export function fromInboxForm(f: InboxForm): InboxSettings {
  return {
    useSignature: f.useSignature,
    signature: f.signature.trim(),
    useOutOfOffice: f.useReply,
    outOfOfficeFirstDate: f.first ? new Date(`${f.first}T00:00:00`).toISOString() : null,
    outOfOfficeLastDate: f.last ? new Date(`${f.last}T23:59:59`).toISOString() : null,
    outOfOfficeSubject: f.subject.trim(),
    outOfOfficeMessage: f.message.trim(),
  };
}

/** What is missing before the form can be saved, or null. */
export function inboxFormProblem(f: InboxForm): 'signature' | 'dates' | 'order' | 'message' | null {
  if (f.useSignature && !f.signature.trim()) return 'signature';
  if (!f.useReply) return null;
  if (!f.first || !f.last) return 'dates';
  if (f.last < f.first) return 'order';
  return f.message.trim() ? null : 'message';
}
