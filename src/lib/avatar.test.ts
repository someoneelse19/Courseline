import { describe, expect, it } from 'vitest';
import { avatarPhoto, initials } from './avatar';

const BASE = 'https://school.instructure.com';

describe('avatarPhoto', () => {
  it("is null for Canvas's placeholders, on any host, with or without one", () => {
    for (const url of [
      'https://school.instructure.com/images/messages/avatar-50.png',
      'https://canvas.uem.es/images/messages/avatar-50.png',
      'https://canvas.uem.es/images/messages/avatar-50.png?1700000000',
      '/images/messages/avatar-50.png',
      'https://school.instructure.com/images/messages/avatar-group-50.png',
      'https://school.instructure.com/images/messages/avatar.png',
      'https://school.instructure.com/images/no_pic.gif',
      'https://school.instructure.com/images/dotted_pic.png',
      'https://du11hjcvx0uqb.cloudfront.net/dist/images/messages/avatar-50.png',
    ])
      expect(avatarPhoto(url, BASE), url).toBeNull();
  });

  it('is null for nothing and for what is not a web address', () => {
    for (const url of [undefined, null, '', '  ', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'http://[bad'])
      expect(avatarPhoto(url, BASE), String(url)).toBeNull();
    expect(avatarPhoto('/images/thumbnails/12/abc')).toBeNull(); // no host to read it from
  });

  it('keeps a photo, and puts the Canvas address in front of one sent without a host', () => {
    expect(avatarPhoto('https://school.instructure.com/images/thumbnails/12345/AbCdEf', BASE)).toBe('https://school.instructure.com/images/thumbnails/12345/AbCdEf');
    expect(avatarPhoto('/images/thumbnails/12345/AbCdEf', BASE)).toBe('https://school.instructure.com/images/thumbnails/12345/AbCdEf');
    expect(avatarPhoto('https://instructure-uploads-eu.s3.eu-west-1.amazonaws.com/account_1/attachments/9/me.jpg?X-Amz-Expires=86400', BASE)).toContain('me.jpg');
  });

  it('asks Gravatar to say "not found" rather than send the placeholder', () => {
    const url = `https://secure.gravatar.com/avatar/0bc83cb571cd1c50ba6f3e8a78ef1346?s=50&d=${encodeURIComponent(`${BASE}/images/messages/avatar-50.png`)}`;
    const out = new URL(avatarPhoto(url, BASE)!);
    expect(out.hostname).toBe('secure.gravatar.com');
    expect(out.searchParams.get('d')).toBe('404');
    expect(out.searchParams.get('s')).toBe('50');
  });
});

describe('initials', () => {
  it('takes the first letters of the first two words', () => {
    expect(initials('Ana María Pérez')).toBe('AM');
    expect(initials('  marta ')).toBe('M');
    expect(initials('Élodie Ünal')).toBe('ÉÜ');
    expect(initials('')).toBe('');
  });
});
