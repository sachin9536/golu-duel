import { describe, expect, it, vi } from 'vitest';
import { createApi } from '../src/net/api';

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('api client', () => {
  it('sends same-origin JSON and validates the response', async () => {
    const fetchImpl = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(json({ user: { id: 'u', username: 'a', displayName: 'A', slot: 1 } })),
    );
    const api = createApi(fetchImpl);
    const r = await api.login('a', 'pw');
    expect(r).toMatchObject({ ok: true, data: { slot: 1 } });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init?.credentials).toBe('same-origin');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ username: 'a', password: 'pw' }));
  });

  it('rejects malformed server data instead of trusting it', async () => {
    const api = createApi(() => Promise.resolve(json({ user: { id: 1 } })));
    expect(await api.me()).toMatchObject({ ok: false, error: 'bad_response' });
  });

  it('turns a 404 into a friendly error, never fake data', async () => {
    const api = createApi(() => Promise.resolve(json({ error: 'not_found' }, 404)));
    const stats = await api.getStats();
    expect(stats.ok).toBe(false);
    if (!stats.ok) {
      expect(stats.status).toBe(404);
      expect(stats.message).toContain('not available');
    }
    expect(await api.listMatches()).toMatchObject({ ok: false });
  });

  it('parses the profile with partial/unknown settings and handles 204 logout', async () => {
    const api = createApi((url) =>
      Promise.resolve(
        typeof url === 'string' && url.endsWith('/logout')
          ? new Response(null, { status: 204 })
          : json({
              profile: {
                displayName: 'A',
                avatarId: 'cat',
                settings: { masterMuted: true, junk: 1, musicVolume: 5 },
              },
            }),
      ),
    );
    expect(await api.logout()).toEqual({ ok: true, data: null });
    const p = await api.getProfile();
    expect(p).toMatchObject({
      ok: true,
      data: { avatarId: 'cat', settings: { masterMuted: true } },
    });
  });

  it('accepts bare and wrapped taunt payloads', async () => {
    const t = { id: 'a', text: 'x', enabled: true, createdAt: 'now' };
    expect(
      await createApi(() => Promise.resolve(json({ taunts: [t] }))).listTaunts(),
    ).toMatchObject({ ok: true, data: [t] });
    expect(await createApi(() => Promise.resolve(json([t]))).listTaunts()).toMatchObject({
      ok: true,
      data: [t],
    });
    expect(
      await createApi(() => Promise.resolve(json({ taunt: t }))).createTaunt('x'),
    ).toMatchObject({ ok: true, data: t });
  });

  it('encodes ids and query strings', async () => {
    const fetchImpl = vi.fn((_u: RequestInfo | URL, _i?: RequestInit) =>
      Promise.resolve(json({ matches: [] })),
    );
    await createApi(fetchImpl).listMatches(10, '2026-01-01T00:00:00.000Z');
    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      '/api/matches?limit=10&before=2026-01-01T00%3A00%3A00.000Z',
    );
  });
});
