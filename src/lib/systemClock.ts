// Times and calendars follow the computer's settings: 12- or 24-hour clock and the first day of the week, unless the
// student picks their own in Settings → General → Date and time. The dev server reads the computer's from macOS and puts
// them in <meta name="courseline-clock"> (see systemClockServer.ts). Anywhere else (the hosted site) the clock is read
// off the browser's own time field (measuredHourCycle) or, where that says nothing, guessed from the time zone and the
// browser's region. The words (month and weekday names) still follow the app language.

export interface SystemClock {
  /** The region's locale, e.g. "en-US": its defaults apply where the settings below are not set. */
  locale?: string;
  hourCycle?: 'h12' | 'h23';
  /** 0 = Sunday ... 6 = Saturday. */
  firstDay?: number;
}

/** The settings in the meta tag; anything malformed is dropped. */
export function parseClock(content: string | null | undefined): SystemClock {
  let raw: unknown;
  try {
    raw = JSON.parse(content ?? '{}');
  } catch {
    return {};
  }
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const clock: SystemClock = {};
  if (typeof r.locale === 'string' && /^[a-z]{2,3}(-([A-Z]{2}|\d{3}))?$/.test(r.locale)) clock.locale = r.locale;
  if (r.hourCycle === 'h12' || r.hourCycle === 'h23') clock.hourCycle = r.hourCycle;
  if (Number.isInteger(r.firstDay) && (r.firstDay as number) >= 0 && (r.firstDay as number) <= 6) clock.firstDay = r.firstDay as number;
  return clock;
}

export const CLOCK_KEY = 'courseline.clock';

/** What the student picked in Settings (a setting that is missing follows the computer). */
export type ClockChoice = Pick<SystemClock, 'hourCycle' | 'firstDay'>;

export function loadClockChoice(): ClockChoice {
  try {
    const { hourCycle, firstDay } = parseClock(localStorage.getItem(CLOCK_KEY));
    return { ...(hourCycle && { hourCycle }), ...(firstDay !== undefined && { firstDay }) };
  } catch {
    return {}; // storage blocked
  }
}

export function saveClockChoice(choice: ClockChoice): void {
  try {
    if (choice.hourCycle === undefined && choice.firstDay === undefined) localStorage.removeItem(CLOCK_KEY);
    else localStorage.setItem(CLOCK_KEY, JSON.stringify(choice));
  } catch {
    /* storage blocked: nothing to keep it in */
  }
  cached = undefined;
}

/** From the width of a time field showing 15:06, in characters: "15:06" is about 5, "03:06 PM" 8 or more. */
export function hourCycleFromWidth(characters: number): 'h12' | 'h23' | undefined {
  if (!(characters >= 4.5 && characters <= 20)) return undefined; // not drawn (no layout), or not a plain time field
  return characters < 6.5 ? 'h23' : 'h12';
}

/**
 * The computer's 12/24-hour switch, which no API tells a page: Chrome says "h12" for English (US) even on a Mac set to
 * 24-hour time, but draws <input type="time"> the way the computer is set. So draw one out of sight, in a monospace font
 * (.clock-probe in index.css), and see whether it has room for AM/PM. Not in Safari, which draws the region's clock whatever
 * the computer says (checked on a Mac, Dec 20, 2026; nothing else in it tells either), nor in Firefox, which draws other
 * things inside the field (it has no ::-webkit- time field parts).
 */
function measuredHourCycle(): 'h12' | 'h23' | undefined {
  if (typeof navigator !== 'undefined' && navigator.vendor.startsWith('Apple')) return undefined;
  if (typeof document === 'undefined' || typeof CSS === 'undefined' || !CSS.supports?.('selector(::-webkit-datetime-edit)')) return undefined;
  const box = document.createElement('div');
  box.className = 'clock-probe';
  box.setAttribute('aria-hidden', 'true');
  const field = document.createElement('input');
  field.type = 'time';
  field.value = '15:06';
  field.tabIndex = -1;
  const ruler = document.createElement('span');
  ruler.textContent = '0000000000';
  box.append(field, ruler);
  document.body.append(box);
  const characters = field.getBoundingClientRect().width / (ruler.getBoundingClientRect().width / 10);
  box.remove();
  return hourCycleFromWidth(characters);
}

/**
 * Whether people in a time zone use the 24-hour clock although their browser may be in US English: Europe (but Greece,
 * Cyprus and Albania) with Spain's and Portugal's islands. A guess, only for browsers that do not tell.
 */
export const zoneUses24h = (timeZone: string | undefined) =>
  /^(Europe\/(?!Athens|Nicosia|Tirane)|Atlantic\/(Canary|Madeira|Azores)|Africa\/Ceuta)/.test(timeZone ?? '');

/** `guessed`: no one told which clock the computer uses (nor did the student pick one), so it may be wrong. */
let cached: { hourCycle: 'h12' | 'h23'; firstDay: number | undefined; guessed: boolean } | undefined;

function regionLocale(clock: SystemClock): string {
  return clock.locale ?? (typeof navigator === 'undefined' ? 'en-US' : navigator.language);
}

function resolve() {
  if (cached) return cached;
  const clock = parseClock(typeof document === 'undefined' ? null : document.querySelector('meta[name="courseline-clock"]')?.getAttribute('content'));
  const choice = loadClockChoice();
  const region = regionLocale(clock);
  // A tag without an hourCycle means the Mac has no switch set: its region decides, as measuring would say.
  let hourCycle = choice.hourCycle ?? clock.hourCycle ?? (clock.locale ? undefined : measuredHourCycle());
  const guessed = !hourCycle && !clock.locale;
  if (guessed && zoneUses24h(Intl.DateTimeFormat().resolvedOptions().timeZone)) hourCycle = 'h23';
  if (!hourCycle) {
    // `hourCycle` is missing from the ES2020 types but every current browser reports it.
    const regional = (new Intl.DateTimeFormat(region, { hour: 'numeric' }).resolvedOptions() as { hourCycle?: string }).hourCycle;
    hourCycle = regional === 'h11' || regional === 'h12' ? 'h12' : 'h23';
  }
  let firstDay = choice.firstDay ?? clock.firstDay;
  if (firstDay === undefined) {
    try {
      const loc = new Intl.Locale(region) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
      const info = loc.getWeekInfo?.() ?? loc.weekInfo;
      if (info) firstDay = info.firstDay % 7; // Intl: 1 = Monday ... 7 = Sunday
    } catch {
      /* old browser: the caller falls back */
    }
  }
  cached = { hourCycle, firstDay, guessed };
  return cached;
}

/** The 12/24-hour clock in use. */
export const currentHourCycle = () => resolve().hourCycle;

/** Whether that clock is only a guess (Safari, Firefox): Settings then says so. */
export const clockIsGuessed = () => resolve().guessed;

/** Date options with that clock (only matters when they show the hour). */
export const withClock = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions =>
  options.hour ? { ...options, hourCycle: resolve().hourCycle } : options;

/** The weekday a calendar week starts on (0 = Sunday ... 6 = Saturday), or `fallback` if unknown. */
export const weekStartDay = (fallback: number): number => resolve().firstDay ?? fallback;

/** Tests: forget the settings read so far. */
export const resetClock = () => {
  cached = undefined;
};
