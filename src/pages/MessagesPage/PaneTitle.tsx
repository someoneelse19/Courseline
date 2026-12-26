import type { ReactNode } from 'react';
import { useOnePane } from '../../hooks/usePhone';

/** The title of a conversation or of New message: the page's `<h1>` where it hides the list, whose title is that otherwise. */
export function PaneTitle({ className, children }: { className: string; children: ReactNode }) {
  const Title = useOnePane() ? 'h1' : 'h2';
  return <Title className={className}>{children}</Title>;
}
