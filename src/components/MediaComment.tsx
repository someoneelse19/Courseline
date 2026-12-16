// A recorded audio or video comment on a submission. Best effort, unverified on the school's Canvas: it plays here
// from Canvas's media address, which the browser loads like any video, without the token (Canvas lets it through when
// the student is signed in to Canvas in this browser, and its media service allows playing it from another site).
// When it cannot play, or Canvas gives no address, it opens in Canvas.

import { useState } from 'react';
import type { SubmissionComment } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { canvasHref } from '../lib/submissionInfo';
import { t } from '../i18n';
import { ExternalLabel, linkClass } from './ui';

type Media = NonNullable<SubmissionComment['media_comment']>;

/** Audio when Canvas says so, by its kind or its file type; video otherwise. */
export const isAudio = (media: Media) => media.media_type === 'audio' || !!media['content-type']?.startsWith('audio/');

export function MediaComment({ media, fallback }: { media: Media; fallback: string | undefined }) {
  const { baseUrl } = useAuth();
  const src = canvasHref(baseUrl, media.url);
  const href = src ?? fallback;
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const audio = isAudio(media);
  if (!href) return null;
  return (
    <div className="mt-1.5 space-y-1.5">
      {src && playing && !failed &&
        (audio ? (
          <audio controls autoPlay src={src} onError={() => setFailed(true)} className="w-full max-w-md" />
        ) : (
          <video controls autoPlay playsInline src={src} onError={() => setFailed(true)} className="max-h-80 w-full max-w-lg rounded-md bg-black" />
        ))}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {src && !playing && (
          <button type="button" onClick={() => setPlaying(true)} className={linkClass}>
            {audio ? t('Play the recording') : t('Play the video')}
          </button>
        )}
        {failed && <span className="text-xs text-muted">{t('It cannot play here; open it in Canvas.')}</span>}
        <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
          <ExternalLabel>{t('Open the recording in Canvas')}</ExternalLabel>
        </a>
      </p>
    </div>
  );
}
