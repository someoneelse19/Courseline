import { useRef, useState, type ReactNode } from 'react';
import { useLocalVoices, useReadAloud } from '../hooks/useReadAloud';
import { getLocale, t } from '../i18n';
import { loadReader, pickVoice, READER_RATES, READER_SIZES, saveReader, type ReaderSettings } from '../lib/reader';
import { HtmlContent } from './HtmlContent';
import { UiIcon } from './icons';
import { Overlay, OverlayPanel } from './Overlay';
import { buttonClass, fieldClass, iconButtonClass, pillClass } from './ui';

/** **Reading view** beside a page, syllabus, post or an assignment's instructions: opens its text in the Reader. */
export function ReaderButton({ title, html }: { title: string; html: string | null | undefined }) {
  const [open, setOpen] = useState(false);
  if (!html?.trim()) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass('ghost', 'sm')}>
        <UiIcon name="fileText" className="h-3.5 w-3.5" />
        {t('Reading view')}
      </button>
      {open && <Reader title={title} html={html} onClose={() => setOpen(false)} />}
    </>
  );
}

const PAPER = { app: 'bg-surface', white: 'force-light bg-white text-neutral-900', cream: 'force-light bg-[#f8f1e3] text-[#3b2f20]' };

/**
 * One text on its own, in larger type and a narrow column, with the size, the space between lines and words, the paper
 * and reading aloud to choose. Reading aloud uses only voices installed on the computer (lib/reader.ts).
 */
function Reader({ title, html, onClose }: { title: string; html: string; onClose: () => void }) {
  const [settings, setSettings] = useState<ReaderSettings>(loadReader);
  const set = (change: Partial<ReaderSettings>) => {
    const next = { ...settings, ...change };
    setSettings(next);
    saveReader(next);
  };
  const box = useRef<HTMLDivElement>(null);
  const voices = useLocalVoices();
  const voice = pickVoice(voices, settings.voice, getLocale());
  const aloud = useReadAloud(box, voice, settings.rate);
  const size = READER_SIZES.indexOf(settings.size as (typeof READER_SIZES)[number]);
  return (
    <Overlay onClose={onClose} label={title}>
      <OverlayPanel tall title={title} onClose={onClose} bodyClassName="">
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-separator px-4 py-2 text-xs">
            <Group label={t('Text size')}>
              <button type="button" disabled={size <= 0} aria-label={t('Smaller text')} title={t('Smaller text')} onClick={() => set({ size: READER_SIZES[size - 1] })} className={iconButtonClass('sm')}>
                <UiIcon name="minus" />
              </button>
              <span className="w-10 text-center tabular-nums">{settings.size}%</span>
              <button type="button" disabled={size >= READER_SIZES.length - 1} aria-label={t('Larger text')} title={t('Larger text')} onClick={() => set({ size: READER_SIZES[size + 1] })} className={iconButtonClass('sm')}>
                <UiIcon name="plus" />
              </button>
            </Group>
            <button type="button" aria-pressed={settings.spacing === 'wide'} onClick={() => set({ spacing: settings.spacing === 'wide' ? 'normal' : 'wide' })} className={pillClass(settings.spacing === 'wide')}>
              {t('More space')}
            </button>
            <Group label={t('Paper')}>
              {(['app', 'white', 'cream'] as const).map((p) => (
                <button key={p} type="button" aria-pressed={settings.paper === p} onClick={() => set({ paper: p })} className={pillClass(settings.paper === p)}>
                  {{ app: t('As the app'), white: t('White'), cream: t('Cream') }[p]}
                </button>
              ))}
            </Group>
            {voice ? (
              <Group label={t('Read aloud')}>
                <button type="button" onClick={aloud.state === 'reading' ? aloud.pause : aloud.play} className={buttonClass('primary', 'sm')}>
                  {aloud.state === 'reading' ? t('Pause') : aloud.state === 'paused' ? t('Go on') : t('Read aloud')}
                </button>
                {aloud.state !== 'idle' && (
                  <button type="button" onClick={aloud.stop} className={buttonClass('ghost', 'sm')}>
                    {t('Stop')}
                  </button>
                )}
                <select aria-label={t('Voice')} value={voice.name} onChange={(e) => set({ voice: e.target.value })} className={`max-w-44 px-2 py-1 ${fieldClass}`}>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.name}>
                      {`${v.name} (${v.lang})`}
                    </option>
                  ))}
                </select>
                <select aria-label={t('Speed')} value={settings.rate} onChange={(e) => set({ rate: Number(e.target.value) })} className={`px-2 py-1 ${fieldClass}`}>
                  {READER_RATES.map((r) => (
                    <option key={r} value={r}>
                      {`${r.toLocaleString(getLocale())}×`}
                    </option>
                  ))}
                </select>
              </Group>
            ) : (
              <span className="text-muted">{t('To read aloud, install a voice in your computer’s settings.')}</span>
            )}
          </div>
          <div className={`min-h-0 flex-1 overflow-y-auto ${PAPER[settings.paper]}`}>
            <div ref={box} data-spacing={settings.spacing} className="reader mx-auto max-w-[42em] px-5 py-8" style={{ fontSize: `${settings.size}%` }}>
              <HtmlContent html={html} />
            </div>
          </div>
        </div>
      </OverlayPanel>
    </Overlay>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {children}
    </div>
  );
}
