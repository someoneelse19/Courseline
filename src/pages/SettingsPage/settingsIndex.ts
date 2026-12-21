import { t } from '../../i18n';
import { foldText } from '../../lib/courseSearch';
import { hasTrackpad } from '../../lib/swipeSettings';

// What "Search settings" looks through. A new card or setting gets a line here (settingsIndex.test.tsx checks that every
// `card` is really the title of a card in its tab). Strings are English keys, looked up with t() when searching.

export interface SettingEntry {
  title: string;
  tab: string;
  /** The title of the card it is in, when that is not `title`. */
  card?: string;
  /** Other text of the setting to find it by: its labels as they read on screen, and words people may type instead. */
  words?: string[];
  /** Only there with a token, or with the extension. */
  only?: 'token' | 'extension';
  /** Not on a phone or tablet. */
  desktop?: boolean;
}

export const SETTINGS: SettingEntry[] = [
  { tab: 'general', title: 'Language', words: ['English', 'Español', 'Português'] },
  { tab: 'general', title: 'Clock', card: 'Date and time', words: ['12-hour (3:06 PM)', '24-hour (15:06)', 'time hour format'] },
  { tab: 'general', title: 'Weeks start on', card: 'Date and time', words: ['Calendar', 'first day Monday Sunday'] },
  { tab: 'general', title: 'Sidebar', words: ['All assignments', 'Calendar', 'Communities', 'Groups', 'My files', 'menu hide show'] },
  { tab: 'general', title: 'Trackpad swipes', words: ['Swipe speed', 'Distance to open a row', 'Distance to reply', 'Bounce', 'gestures calibrate sensitivity two fingers mouse'], desktop: true },
  { tab: 'general', title: 'Leaving Courseline', words: ['links sites trusted ask'] },
  { tab: 'general', title: 'Faster start', words: ['Keep a copy of your courses in this browser', 'offline cache speed storage'], only: 'token' },
  { tab: 'general', title: 'Export and import settings', words: ['backup file move another browser'] },
  { tab: 'general', title: 'Getting started', words: ['Show me around', 'Go through the setup', 'tour help welcome'], only: 'token' },
  { tab: 'appearance', title: 'Theme', words: ['Dark mode', 'Light mode', 'night'] },
  { tab: 'appearance', title: 'Accent color', words: ['buttons links'] },
  { tab: 'appearance', title: 'High contrast', card: 'Accessibility' },
  { tab: 'appearance', title: 'Dyslexia-friendly font', card: 'Accessibility', words: ['OpenDyslexic'] },
  { tab: 'courses', title: 'Choose your courses', words: ['hide show subjects'] },
  { tab: 'courses', title: 'Course order, names, colors and icons', words: ['Nickname', 'rename sort'] },
  { tab: 'courses', title: 'Keep in step with Canvas', card: 'Course order, names, colors and icons', words: ['Bring in Canvas’s nicknames, colors and order'], only: 'token' },
  { tab: 'notifications', title: 'Notifications', words: ['email push alerts'], only: 'token' },
  { tab: 'notifications', title: 'Notifications by course', words: ['mute'], only: 'token' },
  { tab: 'account', title: 'How Courseline gets your data', words: ['Log out', 'Connection', 'sign in access token school'] },
  { tab: 'account', title: 'Token expiry', card: 'How Courseline gets your data', words: ['reminder'], only: 'token' },
  { tab: 'account', title: 'Browser extension', words: ['Sync now'], only: 'extension' },
  { tab: 'account', title: 'Pull a page', only: 'extension' },
  { tab: 'account', title: 'Use an access token instead', only: 'extension' },
  { tab: 'account', title: 'Canvas profile', words: ['Full name', 'Display name', 'Pronouns', 'Bio', 'Change picture', 'photo avatar'], only: 'token' },
  { tab: 'account', title: 'Ways to contact you', words: ['Add an email', 'Add a phone', 'email address phone number'], only: 'token' },
  { tab: 'account', title: 'Canvas time zone and language', words: ['Time zone', 'Language'], only: 'token' },
  { tab: 'account', title: 'Signature and automatic reply', words: ['Sign my messages', 'Reply automatically while I am away', 'out of office vacation'], only: 'token' },
  { tab: 'account', title: 'Access tokens', words: ['Delete', 'revoke keys security'], only: 'token' },
  { tab: 'account', title: 'Recent history', words: ['visited'], only: 'token' },
  { tab: 'account', title: 'More in Canvas', words: ['Help', 'QR code for the Canvas app', 'ePortfolios'], only: 'token' },
];

/** The settings that have every word typed (case and accents aside), those with it in their name first. */
export function searchSettings(query: string, source: 'token' | 'extension', tabLabel: (tab: string) => string): SettingEntry[] {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // The app's own name is in several titles: typing "course" means the courses.
  const has = (text: string) => words.every((w) => text.replace(/courseline/g, '').includes(w));
  const hits = SETTINGS.filter((s) => (!s.only || s.only === source) && (!s.desktop || hasTrackpad()))
    .map((s) => {
      const title = foldText(t(s.title));
      const rest = [s.card ?? '', ...(s.words ?? [])].filter(Boolean).map((w) => t(w));
      return { s, rank: has(title) ? 0 : has(foldText([title, tabLabel(s.tab), ...rest].join(' '))) ? 1 : 2 };
    })
    .filter((x) => x.rank < 2);
  return hits.sort((a, b) => a.rank - b.rank).map((x) => x.s);
}
