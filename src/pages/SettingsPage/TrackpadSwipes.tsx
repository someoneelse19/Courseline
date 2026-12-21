import { useId, useMemo, useRef, useState } from 'react';
import { ChatBubbles } from '../../components/ChatBubbles';
import { UiIcon } from '../../components/icons';
import { SwipeButton } from '../../components/SwipeButton';
import { buttonClass, Card } from '../../components/ui';
import { useRowSwipe } from '../../hooks/useRowSwipe';
import { getLocale, t } from '../../i18n';
import { threadDays, type Threaded } from '../../lib/messages';
import type { RowSide } from '../../lib/swipeMotion';
import { hasTrackpad, setSwipeSettings, SWIPE_DEFAULTS, SWIPE_RANGES, useSwipeSettings, type SwipeNumber } from '../../lib/swipeSettings';

// Settings → General → Trackpad swipes: how two-finger swipes in Messages behave on this computer (lib/swipeSettings.ts),
// with a row and a short thread to try them on, moved by the same code as the real ones. Not shown on a phone or tablet.

export function TrackpadSwipes() {
  const settings = useSwipeSettings();
  const [said, setSaid] = useState('');
  const [went, setWent] = useState<number | null>(null);
  if (!hasTrackpad()) return null;
  const changed = (Object.keys(SWIPE_DEFAULTS) as (keyof typeof SWIPE_DEFAULTS)[]).some((k) => settings[k] !== SWIPE_DEFAULTS[k]);
  const slider = (setting: SwipeNumber, label: string, detail: string, unit: 'px' | 'ms' | 'x' | '%') => (
    <Slider setting={setting} label={label} detail={detail} unit={unit} value={settings[setting]} />
  );
  return (
    <Card title={t('Trackpad swipes')}>
      <p className="-mt-1 mb-3 text-sm text-muted">
        {t('How two-finger swipes in Messages behave on this computer. Try them here: a change counts from your next swipe. Fingers on a touch screen are not affected.')}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <TryRow onDone={setSaid} onEnd={setWent} />
        <TryThread
          onDone={(what) => {
            setSaid(what);
            setWent(null); // that was a row's
          }}
        />
      </div>
      <p role="status" className="mb-4 mt-2 min-h-5 text-sm text-muted">
        {said}
        {said && went !== null ? ` ${t('Your last row swipe went {n} px.', { n: went })}` : ''}
      </p>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {slider('speed', t('Swipe speed'), t('How far things move for the same movement of your fingers.'), 'x')}
        {slider('openAt', t('Distance to open a row'), t('A shorter swipe closes it again.'), 'px')}
        {slider('longAt', t('Distance for a long swipe'), t('How far past the buttons a swipe does the first action at once.'), 'px')}
        {slider('replyAt', t('Distance to reply'), t('How far right a message goes before letting go answers it.'), 'px')}
        {slider('pause', t('Wait before letting go'), t('How long the trackpad has to be still for the swipe to end. Shorter answers sooner; too short cuts a slow swipe in two.'), 'ms')}
        {slider('settle', t('Time to settle'), t('How long a row takes to slide into place.'), 'ms')}
        {slider('bounce', t('Bounce'), t('How much a row swings when it gets there.'), '%')}
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={settings.longLeft} onChange={(e) => setSwipeSettings({ longLeft: e.target.checked })} className="mt-0.5 h-4 w-4 accent-accent-600" />
          <span>
            <span className="block text-sm font-medium">{t('A long swipe left archives')}</span>
            <span className="block text-xs text-muted">{t('Off by default: a quick flick keeps moving after your fingers leave, and could archive by accident.')}</span>
          </span>
        </label>
      </div>
      <button type="button" disabled={!changed} onClick={() => setSwipeSettings(null)} className={`mt-4 ${buttonClass()}`}>
        {t('Reset')}
      </button>
    </Card>
  );
}

function Slider({ setting, label, detail, unit, value }: { setting: SwipeNumber; label: string; detail: string; unit: 'px' | 'ms' | 'x' | '%'; value: number }) {
  const id = useId();
  const { min, max, step } = SWIPE_RANGES[setting];
  const number = (n: number, options?: Intl.NumberFormatOptions) => n.toLocaleString(getLocale(), options);
  const shown = unit === '%' ? number(value, { style: 'percent' }) : unit === 'x' ? `${number(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×` : `${number(value)} ${unit}`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <span className="shrink-0 tabular-nums text-muted">{shown}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={shown}
        aria-describedby={`${id}-detail`}
        // 0.1 steps add up to 0.7000000000000001 and the like.
        onChange={(e) => setSwipeSettings({ [setting]: Math.round(Number(e.target.value) * 100) / 100 })}
        className="mt-1 block w-full accent-accent-600"
      />
      <p id={`${id}-detail`} className="text-xs text-muted">
        {detail}
      </p>
    </div>
  );
}

/** A row as in the conversation list, whose actions only say what they would do. */
function TryRow({ onDone, onEnd }: { onDone: (said: string) => void; onEnd: (px: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<RowSide | null>(null);
  // A long swipe also closes the row right after: what it did stays said.
  const did = useRef(false);
  const act = (what: string) => {
    did.current = true;
    onDone(t('That did: {action}.', { action: what }));
    setOpen(null);
  };
  useRowSwipe(
    { box, content, left, right },
    {
      open,
      onOpen: (side) => {
        setOpen(side);
        if (!did.current) onDone(side ? t('The row stayed open.') : t('The row closed again.'));
      },
      onFull: (side) => act(side === 'left' ? t('Archive') : t('Read')),
      onGrab: () => (did.current = false),
      onEnd,
      leaves: false,
      enabled: true,
    },
  );
  const button = (side: RowSide, label: string, icon: Parameters<typeof UiIcon>[0]['name'], tone: string) => (
    <SwipeButton side={side} open={open} tone={tone} onClick={() => act(label)} icon={<UiIcon name={icon} className="h-5 w-5" />}>
      {label}
    </SwipeButton>
  );
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{t('Swipe this row left or right')}</p>
      <div ref={box} className="relative touch-pan-y overflow-hidden rounded-lg border border-edge">
        <div ref={right} aria-hidden={open !== 'right'} style={{ visibility: 'hidden' }}>
          {button('right', t('Star'), 'star', 'bg-amber-500')}
          {button('right', t('Read'), 'mailUnread', 'bg-accent-600')}
        </div>
        <div ref={left} aria-hidden={open !== 'left'} style={{ visibility: 'hidden' }}>
          {button('left', t('Delete'), 'trash', 'bg-red-600')}
          {button('left', t('Archive'), 'archive', 'bg-neutral-500')}
        </div>
        <div ref={content} className="relative select-none bg-surface-2 px-4 py-4" onClick={() => setOpen(null)}>
          <p className="truncate text-sm font-semibold">{t('A conversation')}</p>
          <p className="truncate text-xs text-muted">{t('Nothing here is sent to Canvas.')}</p>
        </div>
      </div>
    </div>
  );
}

interface Example extends Threaded {
  text: string;
}

/** Two messages as in a thread: swiped right one is answered, swiped left the times show. */
function TryThread({ onDone }: { onDone: (said: string) => void }) {
  const area = useRef<HTMLDivElement>(null);
  const days = useMemo(() => {
    const at = (minutes: number) => new Date(new Date().setHours(10, minutes, 0, 0)).toISOString();
    const messages: Example[] = [
      { id: 1, author_id: 1, created_at: at(4), text: t('Swipe me right to reply') },
      { id: 2, author_id: 2, created_at: at(6), text: t('Swipe left to see the times') },
    ];
    return threadDays(messages, 2);
  }, []);
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{t('Swipe these messages')}</p>
      <div ref={area} className="touch-pan-y overflow-hidden rounded-lg border border-edge bg-surface-2 px-3 pb-2">
        <ChatBubbles days={days} nameOf={() => null} onReply={() => onDone(t('That did: {action}.', { action: t('Reply') }))} swipeArea={area}>
          {(m) => m.text}
        </ChatBubbles>
      </div>
    </div>
  );
}
