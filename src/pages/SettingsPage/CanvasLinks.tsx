// Settings → Canvas account → More in Canvas: what stays in Canvas, as links. The school's Help menu (its own links
// where Canvas lets the student read them, else a link to Canvas, whose menu has them), the QR code that signs the
// Canvas Student app in, and the student's ePortfolios (shown even when there are none: Canvas is where one is made).

import { Link } from 'react-router-dom';
import type { HelpLink } from '../../api/types';
import { Card, ExternalLabel, linkClass, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useEPortfolios, useHelpLinks } from '../../hooks/useCanvasData';
import { helpTarget } from '../../lib/helpLinks';
import { t } from '../../i18n';

/** A link that leaves Courseline, in a new tab. */
function Out({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
      <ExternalLabel>{children}</ExternalLabel>
    </a>
  );
}

function HelpEntry({ link, baseUrl }: { link: HelpLink; baseUrl: string }) {
  const target = helpTarget(link.url, baseUrl);
  if (!target) return null;
  return (
    <li>
      {'to' in target ? (
        <Link to={target.to} className={linkClass}>
          {link.text}
        </Link>
      ) : (
        <Out href={target.href}>{link.text}</Out>
      )}
      {link.subtext && <span className="block text-xs text-muted">{link.subtext}</span>}
    </li>
  );
}

export function CanvasLinks() {
  const base = useAuth().baseUrl ?? '';
  const help = useHelpLinks();
  const portfolios = useEPortfolios();
  const links = (help.data ?? []).filter((l) => helpTarget(l.url, base));
  return (
    <Card title={t('More in Canvas')}>
      <h3 className="text-sm font-medium">{t('Help')}</h3>
      {help.data === undefined && !help.error ? (
        <Spinner />
      ) : links.length ? (
        <ul className="mt-2 space-y-2 text-sm">
          {links.map((l, i) => (
            <HelpEntry key={l.id ?? i} link={l} baseUrl={base} />
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm">
          <Out href={`${base}/`}>{t('Help in Canvas')}</Out>
          <span className="block text-xs text-muted">{t('Your school’s help is in the Help menu of Canvas.')}</span>
        </p>
      )}
      <ul className="mt-4 space-y-3 border-t border-separator pt-3 text-sm">
        <li>
          <Out href={`${base}/profile/qr_mobile_login`}>{t('QR code for the Canvas app')}</Out>
          <span className="block text-xs text-muted">{t('Scan it with the Canvas Student app to sign in there, where your school allows it.')}</span>
        </li>
        {portfolios.data && (
          <li>
            <Out href={`${base}/dashboard/eportfolios`}>{t('ePortfolios')}</Out>
            {portfolios.data.length === 0 && <span className="block text-xs text-muted">{t('You have none yet. Canvas is where you make one.')}</span>}
          </li>
        )}
      </ul>
    </Card>
  );
}
