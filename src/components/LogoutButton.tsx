import { useState, type ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePhone } from '../hooks/usePhone';
import { t, tn } from '../i18n';
import { clearDrafts, draftKeys, draftOwner } from '../lib/editorHtml';
import { useWentBack } from '../lib/pageLeft';
import { savedUserId } from '../lib/savedUser';
import { hasUnsent } from '../lib/unsent';
import { Overlay, OverlayPanel } from './Overlay';
import { ask } from './Question';
import { buttonClass } from './ui';

/**
 * Log out. With unsent drafts saved in this browser (text-entry submissions), asks first whether to delete them, since
 * the next person on this computer could otherwise find them in storage. Asks too when something typed was not sent (a
 * comment, a message), as logging out deletes that. On a phone it always asks, once, with that in the same question.
 */
export function LogoutButton({ className, children }: { className: string; children?: ReactNode }) {
  const { logout, baseUrl, user } = useAuth();
  const owner = draftOwner(baseUrl, user?.id ?? savedUserId());
  const [drafts, setDrafts] = useState(0);
  const phone = usePhone();

  const lost = () => t('You typed something that was not sent. Logging out deletes it.');
  const start = () => {
    const n = draftKeys(owner).length;
    const unsent = hasUnsent(owner);
    if (n > 0) return setDrafts(n);
    if (!unsent && !phone) return logout();
    const text = [phone && t('Log out of Courseline?'), unsent && lost()].filter(Boolean).join(' ');
    void ask({ text, action: t('Log out'), cancel: unsent ? t('Keep working') : undefined, safe: !unsent }).then((yes) => yes && logout());
  };
  const close = () => setDrafts(0);
  useWentBack(close); // the button is in the header, which stays

  return (
    <>
      <button type="button" onClick={start} title={t('Log out')} className={className}>
        {children ?? t('Log out')}
      </button>
      {drafts > 0 && (
        <Overlay onClose={close} label={t('Log out')}>
          <div className="mx-auto max-w-md">
            <OverlayPanel title={t('Log out')} onClose={close} bodyClassName="space-y-3 p-4 text-sm">
              <p>{tn(drafts, 'You have 1 unsent draft saved in this browser.', 'You have {n} unsent drafts saved in this browser.')}</p>
              <p className="text-muted">{t('Delete them if other people use this computer. Drafts you keep come back when you sign in again with this account.')}</p>
              {hasUnsent(owner) && <p>{lost()}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={close} className={buttonClass('secondary')}>
                  {t('Cancel')}
                </button>
                <button type="button" onClick={logout} className={buttonClass('secondary')}>
                  {t('Keep them and log out')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearDrafts(owner);
                    logout();
                  }}
                  className={buttonClass('danger')}
                >
                  {t('Delete them and log out')}
                </button>
              </div>
            </OverlayPanel>
          </div>
        </Overlay>
      )}
    </>
  );
}
