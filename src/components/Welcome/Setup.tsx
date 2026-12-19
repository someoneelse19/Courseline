import { useEffect, useRef } from 'react';
import { t } from '../../i18n';
import { closeWelcome, markWelcomed, openWelcome, type WelcomeStep } from '../../lib/welcome';
import { AccentPicker, ClockSettings, CoursePicker, CourseStylePicker, SettingsImport, ThemePicker } from '../../pages/SettingsPage';
import { Overlay, OverlayPanel } from '../Overlay';
import { buttonClass, Card } from '../ui';

// The quick setup: the Settings cards a new browser needs most, one screen at a time. Each card saves as it is changed,
// so closing half way loses nothing.

const SCREENS = ['courses', 'styles', 'look'] as const;

export function Setup({ step }: { step: Exclude<WelcomeStep, 'choose' | 'tour'> }) {
  const at = step === 'import' ? -1 : SCREENS.indexOf(step);
  const last = at === SCREENS.length - 1;
  // Each screen starts at its top.
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    screen.current?.parentElement?.scrollTo?.(0, 0);
  }, [step]);
  return (
    <Overlay onClose={closeWelcome} label={t('Set up Courseline')}>
      <div className="mx-auto max-w-2xl">
        <OverlayPanel
          title={at < 0 ? t('Set up Courseline') : t('Set up Courseline: step {n} of {total}', { n: at + 1, total: SCREENS.length })}
          onClose={closeWelcome}
          bodyClassName="bg-page p-4"
          footer={
            at >= 0 && (
              <div className="flex items-center justify-between gap-2">
                {at > 0 ? (
                  <button type="button" onClick={() => openWelcome(SCREENS[at - 1])} className={buttonClass()}>
                    {t('Back')}
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" onClick={last ? closeWelcome : () => openWelcome(SCREENS[at + 1])} className={buttonClass('primary')}>
                  {last ? t('Finish') : t('Next')}
                </button>
              </div>
            )
          }
        >
          <div ref={screen} className="space-y-4">
            {step === 'import' && <ImportOrSetUp />}
            {step === 'courses' && <CoursePicker />}
            {step === 'styles' && <CourseStylePicker />}
            {step === 'look' && (
              <>
                <ThemePicker />
                <AccentPicker />
                <ClockSettings />
                <p className="px-1 text-sm text-muted">{t('Everything here, and more, is in Settings.')}</p>
              </>
            )}
          </div>
        </OverlayPanel>
      </div>
    </Overlay>
  );
}

function ImportOrSetUp() {
  return (
    <>
      <Card title={t('Bring your settings from another browser')}>
        <p className="-mt-1 mb-3 text-sm text-muted">
          {t('In the browser you already use, open Settings → General → Export settings. Then pick that file here: your courses, colors, icons and the rest come with it.')}
        </p>
        <div className="flex flex-wrap gap-2">
          <SettingsImport primary beforeReload={markWelcomed} />
        </div>
      </Card>
      <Card title={t('Or set up the essentials here')}>
        <p className="-mt-1 mb-3 text-sm text-muted">{t('Pick the courses you are taking, give them icons and colors, and choose how Courseline looks.')}</p>
        <button type="button" onClick={() => openWelcome('courses')} className={buttonClass()}>
          {t('Set up my courses')}
        </button>
      </Card>
    </>
  );
}
