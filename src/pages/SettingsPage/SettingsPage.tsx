import type { ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import { tabBarClass, tabClass, PageTitle } from '../../components/ui';
import { t } from '../../i18n';
import { AccessibilitySettings, AccentPicker, ThemePicker } from './AppearanceTab';
import { ConnectionCards } from './ConnectionCards';
import { CoursePicker, CourseStylePicker } from './CoursesTab';
import { ClockSettings, GettingStarted, LanguagePicker, SidebarEntries, TrustedSites } from './GeneralTab';
import { AccountCards, NotificationCards } from './SettingsAccount';
import { SettingsTransfer } from './SettingsTransfer';

// Sections are grouped into tabs so the page stays short: General is how Courseline behaves, Appearance how it looks,
// Courses what it shows, Notifications what Canvas sends, Account the sign-in and the Canvas profile. The open tab lives
// in the URL (/settings?tab=courses) so it can be linked to and survives a reload. Add a section: put its card in the
// right tab's list below, or add a tab.
const TABS: { id: string; label: string; cards: ComponentType[] }[] = [
  { id: 'general', label: 'General', cards: [LanguagePicker, ClockSettings, SidebarEntries, TrustedSites, SettingsTransfer, GettingStarted] },
  { id: 'appearance', label: 'Appearance', cards: [ThemePicker, AccentPicker, AccessibilitySettings] },
  { id: 'courses', label: 'Courses', cards: [CoursePicker, CourseStylePicker] },
  { id: 'notifications', label: 'Notifications', cards: [NotificationCards] },
  { id: 'account', label: 'Account', cards: [ConnectionCards, AccountCards] },
];
/** Tabs that were merged into another (the extension's popup links to this one). */
const MOVED: Record<string, string> = { connection: 'account' };

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  // The first tab unless the address asks for another.
  const asked = params.get('tab') ?? '';
  const tab = TABS.find((x) => x.id === (MOVED[asked] ?? asked)) ?? TABS[0];

  return (
    <>
      <PageTitle>{t('Settings')}</PageTitle>
      <div role="tablist" className={`mb-6 ${tabBarClass}`}>
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x}
            onClick={() => setParams(x === TABS[0] ? {} : { tab: x.id }, { replace: true })}
            className={tabClass(tab === x)}
          >
            {t(x.label)}
          </button>
        ))}
      </div>
      <div className="space-y-6">
        {tab.cards.map((CardOf, i) => (
          <CardOf key={`${tab.id}-${i}`} />
        ))}
      </div>
    </>
  );
}
