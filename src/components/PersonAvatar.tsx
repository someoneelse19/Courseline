import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { avatarPhoto, initials } from '../lib/avatar';

/**
 * A person's photo in a circle, or their initials when Canvas has only its placeholder, or the photo does not load
 * (an address that needs Canvas's own sign-in, a removed file): Safari would draw a broken image there.
 */
export function PersonAvatar({ person, size = 'sm' }: { person: { name: string; avatar_url?: string | null }; size?: 'sm' | 'md' | 'lg' }) {
  const { baseUrl } = useAuth();
  const photo = avatarPhoto(person.avatar_url, baseUrl);
  const [failed, setFailed] = useState<string | null>(null);
  const box = { sm: 'h-8 w-8 text-xs', md: 'h-14 w-14 text-base', lg: 'h-16 w-16 text-lg' }[size];
  return photo && failed !== photo ? (
    <img
      src={photo}
      alt=""
      onError={() => setFailed(photo)}
      // bg-fill: what shows while it loads, and in a photo's transparent corners
      className={`${box} shrink-0 overflow-hidden rounded-full bg-fill object-cover`}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  ) : (
    <span aria-hidden className={`flex ${box} shrink-0 items-center justify-center rounded-full bg-fill-strong font-semibold text-muted`}>
      {initials(person.name)}
    </span>
  );
}
