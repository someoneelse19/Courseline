import { Link } from 'react-router-dom';
import type { CoursePerson } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { usePersonProfile } from '../hooks/useCanvasData';
import { t } from '../i18n';
import { PersonAvatar } from './PersonAvatar';
import { Overlay, OverlayPanel } from './Overlay';
import { actionsClass, buttonClass, ExternalLabel, Spinner } from './ui';

// courses-groups: the card that opens on a person's name in the People tab. It shows what the roster already knows
// (name, role, pronouns, picture, email where given) at once, then adds their Canvas profile (title, bio) when the
// school lets students read other people's profiles (GET /users/:id/profile; many refuse it, and then the roster's
// details are all there is). The Message button is the People table's.

export function PersonCard({
  person,
  role,
  courseId,
  self,
  onClose,
}: {
  person: CoursePerson;
  role: string;
  courseId: number;
  self: boolean;
  onClose: () => void;
}) {
  const { source, baseUrl } = useAuth();
  // Only with a token: the extension edition has no profile reader.
  const profile = usePersonProfile(source === 'token' ? person.id : null);
  const p = profile.data ?? null;
  const pronouns = p?.pronouns || person.pronouns;
  const email = person.email ?? p?.primary_email;
  const avatar = p?.avatar_url ?? person.avatar_url;

  return (
    <Overlay onClose={onClose} label={person.name}>
      <div className="mx-auto max-w-md">
        <OverlayPanel title={t('Profile')} onClose={onClose} bodyClassName="p-4">
          <div className="flex items-start gap-4">
            <PersonAvatar person={{ name: person.name, avatar_url: avatar }} size="lg" />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-semibold">
                {person.name}
                {pronouns && <span className="ml-1.5 text-sm font-normal text-muted">({pronouns})</span>}
              </h3>
              <p className="text-sm text-muted">{[role, p?.title].filter(Boolean).join(' · ')}</p>
              {email && (
                <a href={`mailto:${email}`} className="mt-1 block truncate text-sm text-accent-700 underline dark:text-accent-300">
                  {email}
                </a>
              )}
            </div>
          </div>
          {p?.bio && <p className="mt-4 whitespace-pre-line text-sm">{p.bio}</p>}
          {profile.data === undefined && !profile.error && source === 'token' && <Spinner />}
          <div className={`mt-4 ${actionsClass}`}>
            {baseUrl && (
              <a href={`${baseUrl}/courses/${courseId}/users/${person.id}`} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}>
                <ExternalLabel>{t('Open in Canvas')}</ExternalLabel>
              </a>
            )}
            {!self && (
              <Link
                to={`/messages/new?context_id=course_${courseId}&user_id=${person.id}`}
                aria-label={t('Message {name}', { name: person.name })}
                className={buttonClass('primary', 'sm')}
              >
                {t('Message')}
              </Link>
            )}
          </div>
        </OverlayPanel>
      </div>
    </Overlay>
  );
}
