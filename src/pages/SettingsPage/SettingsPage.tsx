import { useSearchParams } from 'react-router-dom';
import { tabBarClass, tabClass, PageTitle } from '../../components/ui';
import { t } from '../../i18n';
import { AccountTab } from './SettingsAccount';
import { ConnectionTab } from './ConnectionTab';
import { LanguagePicker, TrustedSites, SettingsTransfer, ThemePicker, SidebarEntries, AccentPicker, AccessibilitySettings } from './AppearanceTab';
import { CoursePicker, CourseStylePicker } from './CoursesTab';

// Sections are grouped into tabs so the page stays short. The open tab lives in the URL
// (/settings?tab=courses) so it can be linked to and survives a reload. Add a section: put its
// card in the right tab below, or add a tab to TABS.
type Tab = 'connection' | 'appearance' | 'courses' | 'account';
const TABS: { id: Tab; label: string }[] = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'courses', label: 'Courses' },
  { id: 'account', label: 'Canvas account' },
  { id: 'connection', label: 'Connection' },
];

export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  // The first tab (Appearance) unless the address asks for another.
  const asked = params.get('tab');
  const tab: Tab = TABS.some((x) => x.id === asked) ? (asked as Tab) : TABS[0].id;

  return (
    <>
      <PageTitle>{t('Settings')}</PageTitle>
      <div role="tablist" className={`mb-6 ${tabBarClass}`}>
        {TABS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setParams(x.id === TABS[0].id ? {} : { tab: x.id }, { replace: true })}
            className={tabClass(tab === x.id)}
          >
            {t(x.label)}
          </button>
        ))}
      </div>
      <div className="space-y-6">
        {tab === 'connection' ? (
          <ConnectionTab />
        ) : tab === 'account' ? (
          <AccountTab />
        ) : tab === 'appearance' ? (
          <>
            <LanguagePicker />
            <ThemePicker />
            <AccentPicker />
            <AccessibilitySettings />
            <SidebarEntries />
            <TrustedSites />
            <SettingsTransfer />
          </>
        ) : (
          <>
            <CourseStylePicker />
            <CoursePicker />
          </>
        )}
      </div>
    </>
  );
}
