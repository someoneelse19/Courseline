import { lazy, Suspense, useEffect, useState } from 'react';
import { useIsDark } from '../../context/ThemeContext';
import { ErrorMessage, Spinner } from '../ui';
import { t } from '../../i18n';
import { getFileExtension, getMonacoLanguage } from './fileTypes';

const Editor = lazy(() => import('@monaco-editor/react').then(m => ({ default: m.default })));

export function CodeViewer({ fileUrl, fileName, zoom }: { fileUrl: string; fileName: string; zoom: number }) {
  const ext = getFileExtension(fileName);
  const dark = useIsDark();
  const [code, setCode] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const fetchCode = async () => {
      try {
        const res = await fetch(fileUrl);
        if (!res.ok) throw new Error(t('Failed to load file'));
        const text = await res.text();
        setCode(text);
      } catch (err) {
        setError(err as Error);
      } finally {
        setLoading(false);
      }
    };
    fetchCode();
  }, [fileUrl]);

  if (loading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;

  return (
    <Suspense fallback={<Spinner />}>
      <div className="h-full overflow-hidden rounded-md border border-separator">
        <Editor
          height="100%"
          language={getMonacoLanguage(ext)}
          value={code}
          options={{ readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false, fontSize: Math.round(14 * zoom) }}
          theme={dark ? 'vs-dark' : 'light'}
          loading={<Spinner />}
        />
      </div>
    </Suspense>
  );
}
