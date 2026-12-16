import { useEffect, useState } from 'react';
import { t } from '../../i18n';

/** The text of the viewer's local copy (a blob: address), for the text, Markdown and notebook previews. */
export function useFileText(fileUrl: string): { text: string | null; error: Error | null } {
  const [state, setState] = useState<{ text: string | null; error: Error | null }>({ text: null, error: null });
  useEffect(() => {
    let live = true;
    setState({ text: null, error: null });
    fetch(fileUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error(t('Failed to load file'));
        const text = await res.text();
        if (live) setState({ text, error: null });
      })
      .catch((err: Error) => live && setState({ text: null, error: err }));
    return () => {
      live = false;
    };
  }, [fileUrl]);
  return state;
}
