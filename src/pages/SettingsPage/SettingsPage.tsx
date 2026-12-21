import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PullDown } from '../../components/PullDown';
import { TabBar } from '../../components/TabBar';
import { tabClass, PageTitle } from '../../components/ui';
import { t } from '../../i18n';
import { AccessibilitySettings, AccentPicker, ThemePicker } from './AppearanceTab';
import { ConnectionCards } from './ConnectionCards';
import { CoursePicker, CourseStylePicker } from './CoursesTab';
import { ClockSettings, GettingStarted, KeepData, LanguagePicker, SidebarEntries, TrustedSites } from './GeneralTab';
import { AccountCards, NotificationCards } from './SettingsAccount';
import { revealCard, SettingsSearch } from './SettingsSearch';
import { SettingsTransfer } from './SettingsTransfer';
import { TrackpadSwipes } from './TrackpadSwipes';
import type { SettingEntry } from './settingsIndex';

// Sections are grouped into tabs so the page stays short: General is how Courseline behaves, Appearance how it looks,
// Courses what it shows, Notifications what Canvas sends, Account the sign-in and the Canvas profile. The open tab lives
// in the URL (/settings?tab=courses) so it can be linked to and survives a reload. Add a section: put its card in the
// right tab's list below, or add a tab, and a line for it in settingsIndex.ts so the search finds it.
const TABS: { id: string; label: string; cards: ComponentType[] }[] = [
  { id: 'general', label: 'General', cards: [LanguagePicker, ClockSettings, SidebarEntries, TrackpadSwipes, TrustedSites, KeepData, SettingsTransfer, GettingStarted] },
  { id: 'appearance', label: 'Appearance', cards: [ThemePicker, AccentPicker, AccessibilitySettings] },
  { id: 'courses', label: 'Courses', cards: [CoursePicker, CourseStylePicker] },
  { id: 'notifications', label: 'Notifications', cards: [NotificationCards] },
  { id: 'account', label: 'Account', cards: [ConnectionCards, AccountCards] },
];
/** Tabs that were merged into another (the extension's popup links to this one). */
const MOVED: Record<string, string> = { connection: 'account' };

const tabLabel = (id: string) => t(TABS.find((x) => x.id === id)?.label ?? id);

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  // The first tab unless the address asks for another.
  const asked = params.get('tab') ?? '';
  const tab = TABS.find((x) => x.id === (MOVED[asked] ?? asked)) ?? TABS[0];
  const openTab = (id: string) => setParams(id === TABS[0].id ? {} : { tab: id }, { replace: true });

  // A setting opened from the search: its tab, then its card (a new object each time, so the same one works twice).
  const cards = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState<SettingEntry | null>(null);
  useEffect(() => {
    if (wanted && wanted.tab === tab.id && cards.current) return revealCard(cards.current, t(wanted.card ?? wanted.title));
  }, [wanted, tab.id]);

  return (
    <>
      <div className="mb-1 flex flex-wrap items-start justify-between gap-x-6">
        <PageTitle>{t('Settings')}</PageTitle>
        <PullDown className="mb-3 w-full sm:w-auto">
          <SettingsSearch
            tabLabel={tabLabel}
            onOpen={(setting) => {
              openTab(setting.tab);
              setWanted({ ...setting });
            }}
          />
        </PullDown>
      </div>
      <TabBar role="tablist" className="mb-6">
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x}
            onClick={() => {
              setWanted(null);
              openTab(x.id);
            }}
            className={tabClass(tab === x)}
          >
            {t(x.label)}
          </button>
        ))}
      </TabBar>
      <div ref={cards} className="space-y-6">
        {tab.cards.map((CardOf, i) => (
          <CardOf key={`${tab.id}-${i}`} />
        ))}
      </div>
    </>
  );
}
