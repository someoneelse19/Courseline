import { useState } from 'react';
import { t } from '../../i18n';

// Video (.mp4, .webm, .mov…) and audio (.mp3, .m4a, .wav…) play from the viewer's local copy with the browser's own
// controls (the CSP's media-src allows blob:). A format the browser cannot play says so; Download still saves it.

export function MediaViewer({ fileUrl, fileName, kind }: { fileUrl: string; fileName: string; kind: 'video' | 'audio' }) {
  // Which address failed, so another file opened in the same viewer gets its own try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const fail = () => setFailedUrl(fileUrl);
  if (failedUrl === fileUrl) return <p className="p-6 text-center text-sm text-muted">{t('Your browser cannot play this file. Download it to play it on your computer.')}</p>;
  return (
    <div className="flex h-full items-center justify-center rounded-lg bg-fill p-4">
      {kind === 'video' ? (
        <video controls src={fileUrl} aria-label={fileName} onError={fail} className="max-h-full max-w-full rounded-md bg-black" />
      ) : (
        <audio controls src={fileUrl} aria-label={fileName} onError={fail} className="w-full max-w-xl" />
      )}
    </div>
  );
}
