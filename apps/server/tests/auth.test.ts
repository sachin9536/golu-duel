import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setEnabled } from '../src/auth/accounts.js';
import {
  PASSWORD_ONE,
  PASSWORD_TWO,
  TEST_ORIGIN,
  buildTestApp,
  provisionBoth,
  testConfig,
} from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';

let t: TestDb;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.truncateAll();
  await provisionBoth(t);
});

type App = ReturnType<typeof buildTestApp>['app'];

function login(app: App, username: string, password: string, cookie?: string) {
  const req = request(app)
    .post('/api/auth/login')
    .set('Origin', TEST_ORIGIN)
    .send({ username, password });
  return cookie ? req.set('Cookie', cookie) : req;
}

function cookieOf(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const first = raw?.[0];
  if (!first) throw new Error('no set-cookie header');
  return first;
}

function pair(setCookie: string): string {
  return setCookie.split(';')[0] ?? '';
}

function sidOf(setCookie: string): string {
  const value = decodeURIComponent(pair(setCookie).split('=')[1] ?? '');
  return value.slice(2, value.lastIndexOf('.'));
}

const sessionCount = async (): Promise<number> =>
  Number((await t.pool.query<{ c: string }>('select count(*) as c from session')).rows[0]?.c);

describe('login', () => {
  it('logs in both accounts and returns the user', async () => {
    const { app } = buildTestApp(t);
    const a = await login(app, '  ALICE ', PASSWORD_ONE);
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({
      user: { username: 'alice', displayName: 'Alice A', slot: 1 },
    });
    expect(JSON.stringify(a.body)).not.toContain('hash');
    const b = await login(app, 'bob_2', PASSWORD_TWO);
    expect(b.status).toBe(200);
    expect(b.body).toMatchObject({ user: { slot: 2 } });
    expect(await sessionCount()).toBe(2);
  });

  it('sets hardened cookie flags', async () => {
    const { app } = buildTestApp(t);
    const res = await login(app, 'alice', PASSWORD_ONE);
    const c = cookieOf(res);
    expect(c).toMatch(/^golu\.sid=/);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).toMatch(/Path=\//i);
    expect(c).not.toMatch(/Secure/i);
  });

  it('sets Secure when COOKIE_SECURE is true', async () => {
    const config = testConfig({ COOKIE_SECURE: 'true', TRUST_PROXY: 'true' });
    const { app } = buildTestApp(t, { config });
    const res = await login(app, 'alice', PASSWORD_ONE).set('X-Forwarded-Proto', 'https');
    expect(res.status).toBe(200);
    expect(cookieOf(res)).toMatch(/Secure/i);
  });

  it('rotates the session id on login and removes the old session', async () => {
    const { app } = buildTestApp(t);
    const first = cookieOf(await login(app, 'alice', PASSWORD_ONE));
    const second = cookieOf(await login(app, 'alice', PASSWORD_ONE, pair(first)));
    expect(sidOf(second)).not.toBe(sidOf(first));
    const old = await t.pool.query('select 1 from session where sid = $1', [sidOf(first)]);
    expect(old.rowCount).toBe(0);
    expect(await sessionCount()).toBe(1);
  });

  it('survives a refresh: /me works with the same cookie', async () => {
    const { app } = buildTestApp(t);
    const cookie = pair(cookieOf(await login(app, 'bob_2', PASSWORD_TWO)));
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ user: { username: 'bob_2' } });
    const last = await t.pool.query<{ last_login_at: Date | null }>(
      "select last_login_at from users where username = 'bob_2'",
    );
    expect(last.rows[0]?.last_login_at).not.toBeNull();
  });

  it('returns identical 401 bodies for wrong password, unknown user and disabled account', async () => {
    const { app } = buildTestApp(t);
    await setEnabled(t.db, 'bob_2', false);
    const wrong = await login(app, 'alice', 'not the password at all');
    const unknown = await login(app, 'nobody', PASSWORD_ONE);
    const disabled = await login(app, 'bob_2', PASSWORD_TWO);
    for (const r of [wrong, unknown, disabled]) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: 'invalid_credentials' });
      expect(r.headers['set-cookie']).toBeUndefined();
    }
  });

  it('has no registration endpoints', async () => {
    const { app } = buildTestApp(t);
    for (const path of ['/api/auth/register', '/api/users']) {
      const res = await request(app)
        .post(path)
        .set('Origin', TEST_ORIGIN)
        .send({ username: 'mallory', password: 'whatever whatever' });
      expect(res.status).toBe(404);
    }
  });

  it('rate limits repeated failures', async () => {
    const { app } = buildTestApp(t, { loginRateLimit: { max: 3, windowMs: 60_000 } });
    for (let i = 0; i < 3; i++) {
      expect((await login(app, 'alice', 'wrong password!!')).status).toBe(401);
    }
    const blocked = await login(app, 'alice', PASSWORD_ONE);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'too_many_attempts' });
  });

  it('does not let one client lock a username out for everyone else', async () => {
    const config = testConfig({ TRUST_PROXY: 'true' });
    const { app } = buildTestApp(t, { config, loginRateLimit: { max: 3, windowMs: 60_000 } });
    const from = (ip: string, password: string) =>
      request(app)
        .post('/api/auth/login')
        .set('Origin', TEST_ORIGIN)
        .set('X-Forwarded-For', ip)
        .send({ username: 'alice', password });
    for (let i = 0; i < 3; i++) {
      expect((await from('203.0.113.9', 'wrong password!!')).status).toBe(401);
    }
    expect((await from('203.0.113.9', PASSWORD_ONE)).status).toBe(429);
    // The legitimate player, on another address, can still sign in.
    expect((await from('198.51.100.7', PASSWORD_ONE)).status).toBe(200);
  });

  it('rejects malformed bodies', async () => {
    const { app } = buildTestApp(t);
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'alice' });
    expect(res.status).toBe(400);
  });
});

describe('logout and me', () => {
  it('destroys the session on logout', async () => {
    const { app } = buildTestApp(t);
    const cookie = pair(cookieOf(await login(app, 'alice', PASSWORD_ONE)));
    expect(await sessionCount()).toBe(1);
    const out = await request(app)
      .post('/api/auth/logout')
      .set('Origin', TEST_ORIGIN)
      .set('Cookie', cookie);
    expect(out.status).toBe(204);
    expect(await sessionCount()).toBe(0);
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(401);
    expect(me.body).toEqual({ error: 'unauthenticated' });
  });

  it('/me without a cookie is 401', async () => {
    const { app } = buildTestApp(t);
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
  });

  it('/me destroys the session when the user was disabled meanwhile', async () => {
    const { app } = buildTestApp(t);
    const cookie = pair(cookieOf(await login(app, 'alice', PASSWORD_ONE)));
    await t.pool.query("update users set is_enabled = false where username = 'alice'");
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(401);
    expect(await sessionCount()).toBe(0);
  });
});

describe('profile', () => {
  it('requires authentication', async () => {
    const { app } = buildTestApp(t);
    expect((await request(app).get('/api/profile')).status).toBe(401);
    const patch = await request(app)
      .patch('/api/profile')
      .set('Origin', TEST_ORIGIN)
      .send({ displayName: 'x' });
    expect(patch.status).toBe(401);
  });

  it('validates strictly and persists changes', async () => {
    const { app } = buildTestApp(t);
    const cookie = pair(cookieOf(await login(app, 'alice', PASSWORD_ONE)));
    const patch = (body: unknown) =>
      request(app)
        .patch('/api/profile')
        .set('Origin', TEST_ORIGIN)
        .set('Cookie', cookie)
        .send(body as object);

    expect((await patch({ nope: 1 })).status).toBe(400);
    expect((await patch({ settings: { bogus: true } })).status).toBe(400);
    expect((await patch({ displayName: 'x'.repeat(25) })).status).toBe(400);
    expect((await patch({ settings: { musicVolume: 1.5 } })).status).toBe(400);

    const ok = await patch({
      displayName: '  New Name ',
      settings: { masterMuted: true, musicVolume: 0.5 },
    });
    expect(ok.status).toBe(200);
    const next = await patch({ settings: { reducedMotion: 'on' } });
    expect(next.body).toMatchObject({
      profile: {
        settings: {
          masterMuted: true,
          musicVolume: 0.5,
          reducedMotion: 'on',
        },
      },
    });
    const get = await request(app).get('/api/profile').set('Cookie', cookie);
    expect(get.body).toMatchObject({ profile: { displayName: 'New Name' } });
    expect((await patch({})).status).toBe(200);
  });
});

describe('origin and content-type checks', () => {
  it('rejects missing and foreign origins, accepts allowed ones', async () => {
    const { app } = buildTestApp(t);
    const body = { username: 'alice', password: PASSWORD_ONE };
    expect((await request(app).post('/api/auth/login').send(body)).status).toBe(403);
    const evil = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.test')
      .send(body);
    expect(evil.status).toBe(403);
    expect(evil.body).toEqual({ error: 'forbidden_origin' });
    const badReferer = await request(app)
      .post('/api/auth/login')
      .set('Referer', 'https://evil.test/page')
      .send(body);
    expect(badReferer.status).toBe(403);
    const goodReferer = await request(app)
      .post('/api/auth/login')
      .set('Referer', `${TEST_ORIGIN}/login`)
      .send(body);
    expect(goodReferer.status).toBe(200);
    expect(
      (await request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN).send(body)).status,
    ).toBe(200);
  });

  it('rejects non-JSON content types', async () => {
    const { app } = buildTestApp(t);
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .set('Content-Type', 'text/plain')
      .send('username=alice&password=x');
    expect(res.status).toBe(415);
  });
});
