import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { buildTestApp, testConfig } from './helpers/app.js';
import { setupTestDb, type TestDb } from './helpers/db.js';

let t: TestDb;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});

describe('health endpoint', () => {
  it('returns ok with db status and security headers', async () => {
    const { app } = buildTestApp(t);
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok' });
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('returns 503 when the database is down or hangs', async () => {
    const config = testConfig();
    const failing = { query: () => Promise.reject(new Error('down')) } as unknown as typeof t.pool;
    const down = createApp({ config, pool: failing, db: t.db });
    const res = await request(down.app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded', db: 'error' });
    const hanging = { query: () => new Promise(() => undefined) } as unknown as typeof t.pool;
    const stuck = createApp({ config, pool: hanging, db: t.db });
    expect((await request(stuck.app).get('/api/health')).status).toBe(503);
  });

  it('does not expose the environment', async () => {
    const { app } = buildTestApp(t);
    const res = await request(app).get('/health');
    expect(res.body).not.toHaveProperty('env');
  });

  it('returns JSON 404 for unknown api routes', async () => {
    const { app } = buildTestApp(t);
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found' });
  });
});
