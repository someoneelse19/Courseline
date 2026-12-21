import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { SearchBox } from '../../components/SearchBox';
import { chipClass, EmptyState, rowsClass } from '../../components/ui';
import { t } from '../../i18n';
import { searchSettings, type SettingEntry } from './settingsIndex';

/** "Search settings", as on a course: the settings found, each with its tab; opening one goes to its card. */
export function SettingsSearch({ tabLabel, onOpen }: { tabLabel: (tab: string) => string; onOpen: (setting: SettingEntry) => void }) {
  const { source } = useAuth();
  const [text, setText] = useState('');
  return (
    <SearchBox label={t('Search settings')} text={text} onText={setText}>
      {(done) => {
        const found = searchSettings(text, source === 'extension' ? 'extension' : 'token', tabLabel);
        if (!found.length) return <EmptyState>{t('No setting matches your search.')}</EmptyState>;
        return (
          <ul className={rowsClass(2.5)}>
            {found.map((s) => (
              <li key={s.title}>
                <button
                  type="button"
                  onClick={() => {
                    done();
                    onOpen(s);
                  }}
                  className="flex w-full items-center gap-2 py-2.5 text-left"
                >
                  <span className={chipClass}>{tabLabel(s.tab)}</span>
                  <span className="min-w-0 font-medium hover:underline">{t(s.title)}</span>
                </button>
              </li>
            ))}
          </ul>
        );
      }}
    </SearchBox>
  );
}

const GIVE_UP_MS = 6000;
const SETTLED_MS = 1500;

/**
 * Brings the card with this title into view and lights it up for a moment. Cards load on their own (Canvas's answers), so
 * it waits for the card, and keeps it in place while those above it fill in, unless the student scrolls, clicks or types.
 * Returns what stops it.
 */
export function revealCard(page: HTMLElement, title: string): () => void {
  const start = Date.now();
  let placed: { top: number; at: number } | null = null;
  const look = () => {
    const now = Date.now();
    if (placed ? now - placed.at > SETTLED_MS : now - start > GIVE_UP_MS) return stop();
    const card = [...page.querySelectorAll('h2')].find((h) => h.textContent === title)?.closest('section');
    if (!card) return;
    if (placed && Math.abs(card.getBoundingClientRect().top - placed.top) < 1) return;
    card.style.scrollMarginTop = '1rem';
    card.scrollIntoView?.({ block: 'start' });
    if (!placed) {
      card.tabIndex = -1;
      card.focus({ preventScroll: true }); // the keyboard goes on from here
      card.style.outline = 'none';
      card.animate?.([{ boxShadow: '0 0 0 3px rgb(var(--accent-500))' }, { boxShadow: '0 0 0 3px rgb(var(--accent-500))', offset: 0.6 }, { boxShadow: '0 0 0 3px transparent' }], 1800);
    }
    placed = { top: card.getBoundingClientRect().top, at: now };
  };
  const timer = setInterval(look, 100);
  const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
  const stop = () => {
    clearInterval(timer);
    events.forEach((e) => window.removeEventListener(e, stop));
  };
  events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
  look();
  return stop;
}
