import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFetch, json, redirected } from '../test/fakeFetch';
import { CanvasApiError, createClient, downloadTarget, hostedProxyPrefix, normalizeBaseUrl } from './client';
import { setLanguage } from '../i18n';
import { isCut } from './cutList';

afterEach(() => vi.unstubAllGlobals());

const BASE = 'https://school.test';
const make = (extra: Partial<Parameters<typeof createClient>[0]> = {}) => createClient({ baseUrl: BASE, token: 'TOKEN', ...extra });

describe('normalizeBaseUrl', () => {
  it.each([
    ['myschool.instructure.com', 'https://myschool.instructure.com'],
    ['https://x.com/', 'https://x.com'],
    ['https://x.com/api/v1', 'https://x.com'],
    ['https://x.com/courses/12/assignments/5?module_item_id=3#submit', 'https://x.com'], // a link copied from Canvas
    ['x.com/login/canvas', 'https://x.com'],
    ['not an address', 'https://not an address'],
    ['  http://localhost:3000///  ', 'http://localhost:3000'],
    ['http://school.instructure.com', 'https://school.instructure.com'], // the token never goes out over plain http
    ['http://localhost.evil.test', 'https://localhost.evil.test'],
  ])('%s -> %s', (input, expected) => expect(normalizeBaseUrl(input)).toBe(expected));
});

describe('requests', () => {
  it('sends the bearer token and never Canvas cookies', async () => {
    const { calls } = installFetch(() => json({ id: 1 }));
    await make().get('/users/self/profile');
    expect(calls[0].url.href).toBe('https://school.test/api/v1/users/self/profile');
    expect(calls[0].headers.Authorization).toBe('Bearer TOKEN');
    expect(calls[0].init?.credentials).toBe('omit');
  });

  it('writes brackets for array params', async () => {
    const { calls } = installFetch(() => json([]));
    await make().get('/courses', { include: ['total_scores', 'term'], enrollment_state: 'active', skipped: undefined });
    expect(calls[0].url.search).toBe('?include%5B%5D=total_scores&include%5B%5D=term&enrollment_state=active');
  });

  it('sends JSON bodies for writes', async () => {
    const { calls } = installFetch(() => json({ ok: true }));
    await make().send('POST', '/x', { submission: { body: 'hi' } });
    expect(calls[0].init?.method).toBe('POST');
    expect(calls[0].headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ submission: { body: 'hi' } });
  });

  it('goes through the dev proxy prefix when configured', async () => {
    const { calls } = installFetch(() => json([]));
    await make({ proxyPrefix: '/canvas-proxy' }).get('/courses');
    expect(calls[0].url.pathname).toBe('/canvas-proxy/api/v1/courses');
  });

  it('goes through the hosted proxy, with the Canvas host in the path', async () => {
    const prefix = hostedProxyPrefix(BASE, 'https://api.courseline.app/');
    expect(prefix).toBe('https://api.courseline.app/school.test');
    const { calls } = installFetch(() => json([]));
    await make({ proxyPrefix: prefix }).get('/courses');
    expect(calls[0].url.href).toBe('https://api.courseline.app/school.test/api/v1/courses');
    expect(downloadTarget('https://school.test/files/5/download?verifier=v', BASE, prefix)).toBe('https://api.courseline.app/school.test/files/5/download?verifier=v');
  });
});

describe('getAll pagination', () => {
  const link = (page: number) => `<https://school.test/api/v1/courses?page=${page}&per_page=100>; rel="next"`;

  it('follows Link rel=next until it runs out and asks for 100 per page', async () => {
    const { calls } = installFetch(({ url }) => {
      const page = Number(url.searchParams.get('page') ?? 1);
      return json([{ id: page }], page < 3 ? { headers: { Link: link(page + 1), 'Content-Type': 'application/json' } } : {});
    });
    const all = await make().getAll<{ id: number }>('/courses');
    expect(all.map((c) => c.id)).toEqual([1, 2, 3]);
    expect(calls[0].url.searchParams.get('per_page')).toBe('100');
  });

  it('re-roots next-page URLs on the proxy', async () => {
    const { calls } = installFetch(({ url }) => (url.searchParams.get('page') ? json([{ id: 2 }]) : json([{ id: 1 }], { headers: { Link: link(2) } })));
    await make({ proxyPrefix: '/canvas-proxy' }).getAll('/courses');
    expect(calls[1].url.pathname).toBe('/canvas-proxy/api/v1/courses');
  });

  it('stops after 50 pages instead of looping forever, and says the list was cut', async () => {
    const { calls } = installFetch(() => json([{ id: 1 }], { headers: { Link: link(2) } }));
    const list = await make().getAll('/courses');
    expect(calls).toHaveLength(50);
    expect(isCut(list)).toBe(true);
    expect(JSON.parse(JSON.stringify(list))).toHaveLength(50); // still a plain array to everything else
  });

  it('does not mark a list that ends before the limit as cut', async () => {
    installFetch(({ url }) => (url.searchParams.get('page') ? json([{ id: 2 }]) : json([{ id: 1 }], { headers: { Link: link(2) } })));
    expect(isCut(await make().getAll('/courses'))).toBe(false);
  });
});

describe('error mapping', () => {
  const failing = async (status: number, body: string, onUnauthorized = vi.fn()) => {
    installFetch(() => new Response(body, { status }));
    const err = await make({ onUnauthorized }).get('/x').catch((e: unknown) => e);
    return { err: err as CanvasApiError, onUnauthorized };
  };

  it('a bad token is "unauthorized" and logs you out', async () => {
    const { err, onUnauthorized } = await failing(401, JSON.stringify({ errors: [{ message: 'Invalid access token.' }] }));
    expect(err).toBeInstanceOf(CanvasApiError);
    expect(err.kind).toBe('unauthorized');
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it.each([
    ['Expired access token.', { errors: [{ message: 'Expired access token.', expired_at: '2026-12-01T00:00:00Z' }] }],
    ['Revoked access token.', { errors: [{ message: 'Revoked access token.' }] }],
  ])('so is "%s", without asking Canvas again', async (_, body) => {
    const { calls } = installFetch(() => json(body, { status: 401 }));
    const onUnauthorized = vi.fn();
    await expect(make({ onUnauthorized }).get('/x')).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(calls).toHaveLength(1);
  });

  it.each([
    ['a hidden Files tab', { status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] }],
    ['the same with Canvas in Spanish', { status: 'unauthorized', errors: [{ message: 'usuario no autorizado para realizar esta acción' }] }],
    ["a quiz's hidden results", { status: 'unauthorized', message: 'Cannot view questions due to quiz settings' }],
    ['an email address still to confirm', { status: 'unverified', errors: [{ message: 'no hasta verificar el correo' }] }],
    ['a token without the scope', { errors: [{ message: 'Insufficient scopes on access token.' }] }],
  ])('%s is only "forbidden", with what Canvas said, and keeps you logged in without a question', async (_, body) => {
    const { calls } = installFetch(() => json(body, { status: 401 }));
    const onUnauthorized = vi.fn();
    const err = await make({ onUnauthorized }).get('/x').catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 401, kind: 'forbidden', message: 'errors' in body ? body.errors[0].message : body.message });
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
  });

  describe('a 401 that does not say whether it is the token', () => {
    const unclear = () => json({ message: 'This endpoint only works against the current user' }, { status: 401 });
    /** Everything answers 401 but the question whether the token is good, answered by `self`. */
    const asked = async (self: () => Response | Promise<Response>, answer = unclear) => {
      const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/users/self' ? self() : answer()));
      const onUnauthorized = vi.fn();
      const client = make({ onUnauthorized });
      const errors = await Promise.all(['/a', '/b', '/c'].map((p) => client.get(p).catch((e: unknown) => e as CanvasApiError)));
      return { client, kinds: errors.map((e) => (e as CanvasApiError).kind), message: (errors[0] as CanvasApiError).message, onUnauthorized, questions: () => calls.filter((c) => c.url.pathname === '/api/v1/users/self') };
    };

    it('is asked about once for several together, with the token, and signs nobody out when it is good', async () => {
      const { client, kinds, message, onUnauthorized, questions } = await asked(() => json({ id: 42 }));
      expect(kinds).toEqual(['forbidden', 'forbidden', 'forbidden']);
      expect(message).toBe('This endpoint only works against the current user');
      expect(onUnauthorized).not.toHaveBeenCalled();
      expect(questions()).toHaveLength(1);
      expect(questions()[0].headers.Authorization).toBe('Bearer TOKEN');
      await new Promise((r) => setTimeout(r, 5));
      await client.get('/later').catch(() => {});
      expect(questions()).toHaveLength(2); // a later one is a new question
    });

    it('is not asked about again for an answer that was already on its way', async () => {
      let late = () => {};
      const slow = new Promise<Response>((done) => (late = () => done(unclear())));
      const { calls } = installFetch(({ url }) => (url.pathname === '/api/v1/slow' ? slow : url.pathname === '/api/v1/users/self' ? json({ id: 42 }) : unclear()));
      const client = make();
      const waiting = client.get('/slow').catch((e: unknown) => e);
      await new Promise((r) => setTimeout(r, 5));
      await client.get('/a').catch(() => {});
      late();
      expect(await waiting).toMatchObject({ kind: 'forbidden' });
      expect(calls.filter((c) => c.url.pathname === '/api/v1/users/self')).toHaveLength(1);
    });

    it.each([
      ['Canvas rejects the token', { errors: [{ message: 'Revoked access token.' }] }],
      ['Canvas does not know who asks', { status: 'unauthenticated', errors: [{ message: 'Autorización del usuario requerida' }] }],
    ])('signs out when %s', async (_, body) => {
      const { kinds, onUnauthorized, questions } = await asked(() => json(body, { status: 401 }));
      expect(kinds).toEqual(['unauthorized', 'unauthorized', 'unauthorized']);
      expect(onUnauthorized).toHaveBeenCalled();
      expect(questions()).toHaveLength(1); // the question's own 401 asks nothing
    });

    it.each<[string, () => Response | Promise<Response>]>([
      ['no connection', () => Promise.reject(new TypeError('Failed to fetch'))],
      ['a server error', () => new Response('', { status: 503 })],
      ['the rate limit', () => new Response('403 Forbidden (Rate Limit Exceeded)', { status: 403 })],
      ['a 401 that is not from Canvas', () => new Response('<html>Sign in to the Wi-Fi</html>', { status: 401 })],
    ])('signs nobody out when the question meets %s', async (_, self) => {
      const { kinds, onUnauthorized } = await asked(self);
      expect(kinds).toEqual(['forbidden', 'forbidden', 'forbidden']);
      expect(onUnauthorized).not.toHaveBeenCalled();
    });

    it('does not show a web page as the message', async () => {
      const { message } = await asked(() => json({ id: 42 }), () => new Response('<!DOCTYPE html><p>Unauthorized</p>', { status: 401 }));
      expect(message).toBe('You do not have permission to view this.');
    });

    it('holds for what a file upload confirms with the token too', async () => {
      const confirm = 'https://school.test/api/v1/files/44/create_success?uuid=u';
      installFetch(({ url }) => {
        if (url.pathname === '/api/v1/slot') return json({ upload_url: 'https://storage.test/up' });
        if (url.host === 'storage.test') return new Response('', { status: 201, headers: { Location: confirm } });
        return url.pathname === '/api/v1/users/self' ? json({ id: 42 }) : unclear();
      });
      const onUnauthorized = vi.fn();
      await expect(make({ onUnauthorized }).uploadFile('/slot', new File(['x'], 'a.txt'))).rejects.toMatchObject({ kind: 'forbidden' });
      expect(onUnauthorized).not.toHaveBeenCalled();
    });
  });

  it('a 403 saying "Rate Limit Exceeded" is a rate limit, a plain 403 is forbidden', async () => {
    expect((await failing(403, '403 Forbidden (Rate Limit Exceeded)')).err.kind).toBe('rate_limit');
    expect((await failing(403, 'nope')).err.kind).toBe('forbidden');
    expect((await failing(429, '')).err.kind).toBe('rate_limit');
  });

  it('maps 404, 5xx and everything else', async () => {
    expect((await failing(404, '')).err.kind).toBe('not_found');
    expect((await failing(503, '')).err.kind).toBe('server');
    expect((await failing(400, JSON.stringify({ errors: [{ message: 'bad include' }] }))).err.message).toBe('bad include');
  });

  it("is told in the student's language; what Canvas says stays as it came", async () => {
    try {
      setLanguage('es');
      expect((await failing(503, '')).err.message).toBe('Canvas tuvo un error en su servidor. Inténtalo de nuevo en un momento.');
      expect((await failing(418, '')).err.message).toBe('La petición falló (418).');
      expect((await failing(404, JSON.stringify({ errors: [{ message: 'El recurso no existe.' }] }))).err.message).toBe('El recurso no existe.');
      setLanguage('pt');
      expect((await failing(403, '')).err.message).toBe('Você não tem permissão para ver isto.');
    } finally {
      setLanguage('en');
    }
  });

  it('a failed fetch (offline, DNS, CORS) is a "network" error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const err = (await make().get('/x').catch((e: unknown) => e)) as CanvasApiError;
    expect(err.kind).toBe('network');
  });
});

describe('downloadTarget', () => {
  const signed = 'https://school.test/files/55/download?download_frd=1&verifier=abc';
  it('re-roots Canvas URLs on the proxy', () => expect(downloadTarget(signed, BASE, '/canvas-proxy')).toBe('/canvas-proxy/files/55/download?download_frd=1&verifier=abc'));
  it('leaves them alone without a proxy', () => expect(downloadTarget(signed, 'school.test', 'https://school.test')).toBe(signed));
  it('resolves relative URLs against Canvas, not the app', () => expect(downloadTarget('/files/55/download?v=1', 'https://school.test/', '/canvas-proxy')).toBe('/canvas-proxy/files/55/download?v=1'));
  it('does not rewrite other hosts', () => expect(downloadTarget('https://storage.test/x.pdf?t=1', BASE, '/canvas-proxy')).toBe('https://storage.test/x.pdf?t=1'));
});

describe('getBlob', () => {
  it('returns the bytes without an Authorization header (signed URLs carry their own)', async () => {
    const { calls } = installFetch(() => new Response('PDFDATA'));
    const blob = await make().getBlob('https://school.test/files/1/download?verifier=v');
    expect(await blob.text()).toBe('PDFDATA');
    expect(calls[0].headers.Authorization).toBeUndefined();
  });

  it('throws a CanvasApiError on a failed download', async () => {
    installFetch(() => new Response('', { status: 403 }));
    await expect(make().getBlob('https://school.test/f')).rejects.toMatchObject({ status: 403 });
  });
});

describe('uploadFile (Canvas three-step upload)', () => {
  const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
  const slot = (extra: object = {}) => ({ upload_url: 'https://storage.test/upload', upload_params: { key: 'k1', policy: 'p' }, ...extra });
  const isSlot = (url: URL) => url.pathname === '/api/v1/courses/1/assignments/2/submissions/self/files';
  const upload = (client = make()) => client.uploadFile('/courses/1/assignments/2/submissions/self/files', file);

  it('asks for a slot with the file details, then posts params first and the file last', async () => {
    const { calls } = installFetch(
      ({ url }) => (isSlot(url) ? json(slot()) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 42 }, { status: 201 }) : undefined),
    );
    expect(await upload()).toMatchObject({ id: 42 });
    expect(JSON.parse(String(calls[0].init?.body))).toMatchObject({ name: 'notes.txt', size: 5, content_type: 'text/plain' });
    const form = calls[1].init?.body as FormData;
    expect([...form.keys()]).toEqual(['key', 'policy', 'file']);
    expect(calls[1].headers.Authorization).toBeUndefined(); // storage host must not see the token
  });

  it('uses the slot\'s own name for the file field', async () => {
    const { calls } = installFetch(
      ({ url }) => (isSlot(url) ? json(slot({ file_param: 'upload' })) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({ id: 1 }) : undefined),
    );
    await upload();
    expect([...(calls[1].init?.body as FormData).keys()].pop()).toBe('upload');
  });

  it('accepts a confirmation that arrives after the browser followed the redirect', async () => {
    installFetch(
      ({ url }) => (isSlot(url) ? json(slot()) : undefined),
      ({ url }) => (url.host === 'storage.test' ? redirected(json({ id: 43 }), 'https://school.test/api/v1/files/43/create_success?uuid=u') : undefined),
    );
    expect(await upload()).toMatchObject({ id: 43 });
  });

  it('confirms with the token when the redirect target answers 401', async () => {
    const confirm = 'https://school.test/api/v1/files/44/create_success?uuid=u';
    const { calls } = installFetch(
      ({ url }) => (isSlot(url) ? json(slot()) : undefined),
      ({ url }) => (url.host === 'storage.test' ? redirected(new Response('', { status: 401 }), confirm) : undefined),
      ({ url, headers }) => (url.pathname === '/api/v1/files/44/create_success' && headers.Authorization ? json({ id: 44 }) : undefined),
    );
    expect(await upload()).toMatchObject({ id: 44 });
    expect(calls[2].headers.Authorization).toBe('Bearer TOKEN');
  });

  it('confirms through a Location header when the storage answer carries no file', async () => {
    installFetch(
      ({ url }) => (isSlot(url) ? json(slot()) : undefined),
      ({ url }) => (url.host === 'storage.test' ? new Response('', { status: 201, headers: { Location: 'https://school.test/api/v1/files/45/create_success?uuid=u' } }) : undefined),
      ({ url }) => (url.pathname === '/api/v1/files/45/create_success' ? json({ id: 45 }) : undefined),
    );
    expect(await upload()).toMatchObject({ id: 45 });
  });

  it('never sends the token to a confirm address on another host', async () => {
    const { calls } = installFetch(
      ({ url }) => (isSlot(url) ? json(slot()) : undefined),
      ({ url }) => (url.host === 'storage.test' ? new Response('', { status: 201, headers: { Location: 'https://elsewhere.test/confirm' } }) : undefined),
      ({ url }) => (url.host === 'elsewhere.test' ? json({ id: 46 }) : undefined),
    );
    expect(await upload()).toMatchObject({ id: 46 });
    expect(calls[2].url.host).toBe('elsewhere.test');
    expect(calls[2].headers.Authorization).toBeUndefined();
  });

  it('routes an upload URL on Canvas itself through the dev proxy', async () => {
    const { calls } = installFetch(
      ({ url }) => (isSlot(url) || url.pathname.endsWith('/submissions/self/files') ? json(slot({ upload_url: 'https://school.test/files/upload' })) : undefined),
      ({ url }) => (url.pathname === '/canvas-proxy/files/upload' ? json({ id: 7 }) : undefined),
    );
    expect(await upload(make({ proxyPrefix: '/canvas-proxy' }))).toMatchObject({ id: 7 });
    expect(calls[1].url.pathname).toBe('/canvas-proxy/files/upload');
  });

  it('explains a browser-blocked upload (CORS on the storage host)', async () => {
    installFetch(({ url }) => (isSlot(url) ? json(slot()) : undefined));
    vi.mocked(fetch).mockImplementationOnce(async () => json(slot())).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err = (await upload().catch((e: unknown) => e)) as CanvasApiError;
    expect(err.kind).toBe('network');
    expect(err.message).toMatch(/blocked/i);
  });

  it('fails clearly when Canvas never confirms', async () => {
    installFetch(
      ({ url }) => (isSlot(url) ? json(slot()) : undefined),
      ({ url }) => (url.host === 'storage.test' ? json({}) : undefined),
    );
    await expect(upload()).rejects.toThrow(/did not confirm the upload of notes\.txt/);
  });
});
