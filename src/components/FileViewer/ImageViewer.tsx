import { useRef, useState } from 'react';
import { ErrorMessage, Spinner } from '../ui';
import { t } from '../../i18n';

export function ImageViewer({ fileUrl, fileName, zoom }: { fileUrl: string; fileName: string; zoom: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ w: number; fit: number } | null>(null);
  const [error, setError] = useState<Error | null>(null);

  return (
    <div ref={boxRef} data-scroll-frame className="h-full overflow-auto rounded-lg bg-fill p-4">
      {error && <ErrorMessage error={error} />}
      {!natural && !error && <Spinner />}
      <img
        data-zoom-content
        src={fileUrl}
        alt={fileName}
        onLoad={(e) => {
          const w = e.currentTarget.naturalWidth;
          // At 100% the image fits the panel (never upscaled); zoom scales from there.
          setNatural({ w, fit: Math.min(1, ((boxRef.current?.clientWidth ?? w) - 32) / w) });
        }}
        onError={() => setError(new Error(t('Failed to load image')))}
        className="mx-auto block h-auto max-w-none rounded-sm"
        style={natural ? { width: natural.w * natural.fit * zoom } : { visibility: 'hidden', width: 0 }}
      />
    </div>
  );
}
