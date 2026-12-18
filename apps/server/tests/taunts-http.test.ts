import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CUSTOM_TAUNT_MAX_COUNT, SAMPLE_TAUNTS, type CustomTaunt } from '@golu/shared';
import { PASSWORD_ONE, PASSWORD_TWO, TEST_ORIGIN, provisionBoth } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import { loginCookie, startTestServer, type TestServer } from './helpers/realtime.js';

let t: TestDb;
let server: TestServer;
let alice: string;
let bob: string;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.truncateAll();
  await provisionBoth(t);
  server = await startTestServer(t, { tauntWriteLimit: { max: 40, windowMs: 60_000 } });
  alice = await loginCookie(server.app, 'alice', PASSWORD_ONE);
  bob = await loginCookie(server.app, 'bob_2', PASSWORD_TWO);
});
afterEach(async () => {
  await server.close();
});

const api = (method: 'get' | 'post' | 'patch' | 'delete', path: string, cookie: string) =>
  request(server.app)[method](path).set('Origin', TEST_ORIGIN).set('Cookie', cookie);

describe('/api/taunts', () => {
  it('requires auth and a valid origin', async () => {
    await request(server.app).get('/api/taunts').expect(401);
    await request(server.app)
      .post('/api/taunts')
      .set('Cookie', alice)
      .send({ text: 'hi there' })
      .expect(403);
  });

  it('seeds the sample taunts exactly once per user', async () => {
    const first = (await api('get', '/api/taunts', alice).expect(200)).body as CustomTaunt[];
    expect(first.map((x) => x.text)).toEqual([...SAMPLE_TAUNTS]);
    expect(first.every((x) => x.enabled)).toBe(true);
    const [one] = first;
    await api('delete', `/api/taunts/${one?.id}`, alice).expect(204);
    const second = (await api('get', '/api/taunts', alice).expect(200)).body as CustomTaunt[];
    expect(second).toHaveLength(SAMPLE_TAUNTS.length - 1);
    const concurrent = await Promise.all([
      api('get', '/api/taunts', bob),
      api('get', '/api/taunts', bob),
    ]);
    expect((concurrent[0].body as CustomTaunt[]).length).toBe(SAMPLE_TAUNTS.length);
    expect((concurrent[1].body as CustomTaunt[]).length).toBe(SAMPLE_TAUNTS.length);
  });

  it('creates, edits, toggles and deletes; HTML-ish text is stored verbatim', async () => {
    const text = '  <script>alert("x")</script> & co  ';
    const created = await api('post', '/api/taunts', alice).send({ text }).expect(201);
    expect(created.body).toMatchObject({ text: text.trim(), enabled: true });
    const id = (created.body as CustomTaunt).id;
    const patched = await api('patch', `/api/taunts/${id}`, alice)
      .send({ text: 'edited', enabled: false })
      .expect(200);
    expect(patched.body).toMatchObject({ id, text: 'edited', enabled: false });
    await api('patch', `/api/taunts/${id}`, alice).send({}).expect(400);
    await api('patch', `/api/taunts/${id}`, alice).send({ text: '' }).expect(400);
    await api('post', '/api/taunts', alice)
      .send({ text: 'x'.repeat(101) })
      .expect(400);
    await api('post', '/api/taunts', alice).send({ text: 'a\nb' }).expect(400);
    await api('post', '/api/taunts', alice).send({ text: 'ok', extra: 1 }).expect(400);
    await api('delete', `/api/taunts/${id}`, alice).expect(204);
    await api('delete', `/api/taunts/${id}`, alice).expect(404);
    await api('delete', '/api/taunts/not-a-uuid', alice).expect(400);
    const list = (await api('get', '/api/taunts', alice)).body as CustomTaunt[];
    expect(list.find((x) => x.id === id)).toBeUndefined();
  });

  it('only exposes and mutates the owner’s rows', async () => {
    const mine = (await api('post', '/api/taunts', alice).send({ text: 'mine' }).expect(201))
      .body as CustomTaunt;
    await api('patch', `/api/taunts/${mine.id}`, bob).send({ text: 'hijack' }).expect(404);
    await api('delete', `/api/taunts/${mine.id}`, bob).expect(404);
    const theirs = (await api('get', '/api/taunts', bob).expect(200)).body as CustomTaunt[];
    expect(theirs.find((x) => x.id === mine.id)).toBeUndefined();
    const own = (await api('get', '/api/taunts', alice)).body as CustomTaunt[];
    expect(own.find((x) => x.id === mine.id)?.text).toBe('mine');
  });

  it('caps the number of taunts per user with 409', async () => {
    await api('get', '/api/taunts', alice).expect(200);
    const room = CUSTOM_TAUNT_MAX_COUNT - SAMPLE_TAUNTS.length;
    for (let i = 0; i < room; i++) {
      await api('post', '/api/taunts', alice)
        .send({ text: `line ${i}` })
        .expect(201);
    }
    const over = await api('post', '/api/taunts', alice).send({ text: 'one too many' });
    expect(over.status).toBe(409);
    expect(over.body).toEqual({ error: 'taunt_limit_reached' });
  });
});

describe('/api/taunts rate limit', () => {
  it('returns 429 after too many writes per user (other users unaffected)', async () => {
    await server.close();
    server = await startTestServer(t, { tauntWriteLimit: { max: 3, windowMs: 60_000 } });
    alice = await loginCookie(server.app, 'alice', PASSWORD_ONE);
    bob = await loginCookie(server.app, 'bob_2', PASSWORD_TWO);
    for (let i = 0; i < 3; i++) {
      await api('post', '/api/taunts', alice)
        .send({ text: `n${i}` })
        .expect(201);
    }
    const limited = await api('post', '/api/taunts', alice).send({ text: 'n4' });
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ error: 'rate_limited' });
    await api('get', '/api/taunts', alice).expect(200);
    await api('post', '/api/taunts', bob).send({ text: 'fine' }).expect(201);
  });
});
