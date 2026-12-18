import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';

const SECRET = 'x'.repeat(32);

describe('config', () => {
  it('refuses production without SESSION_SECRET', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgres://u:p@h/d' }),
    ).toThrow(/SESSION_SECRET/);
  });
  it('refuses a short SESSION_SECRET', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://u:p@h/d',
        SESSION_SECRET: 'short',
      }),
    ).toThrow(/SESSION_SECRET/);
  });
  it('requires APP_ORIGIN in production and normalises origins', () => {
    const base = { SESSION_SECRET: SECRET, DATABASE_URL: 'postgres://u:p@h/d' };
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/APP_ORIGIN/);
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', APP_ORIGIN: ' , ' })).toThrow(
      /APP_ORIGIN/,
    );
    expect(() => loadConfig({ ...base, NODE_ENV: 'development', APP_ORIGIN: 'nonsense' })).toThrow(
      /APP_ORIGIN/,
    );
    const c = loadConfig({
      ...base,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://golu.example.com/, https://b.example.com/app',
    });
    expect(c.allowedOrigins).toEqual(['https://golu.example.com', 'https://b.example.com']);
  });
  it('defaults cookieSecure by environment and allows explicit override', () => {
    const base = {
      SESSION_SECRET: SECRET,
      DATABASE_URL: 'postgres://u:p@h/d',
      APP_ORIGIN: 'https://golu.example.com',
    };
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).cookieSecure).toBe(true);
    expect(loadConfig({ ...base, NODE_ENV: 'development' }).cookieSecure).toBe(false);
    expect(
      loadConfig({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'false' }).cookieSecure,
    ).toBe(false);
  });
  it('parses origins, ssl and proxy flags', () => {
    const c = loadConfig({
      NODE_ENV: 'development',
      SESSION_SECRET: SECRET,
      DATABASE_URL: 'postgres://u:p@h/d',
      APP_ORIGIN: 'http://a.test, https://b.test',
      DATABASE_SSL: 'require',
      TRUST_PROXY: 'true',
    });
    expect(c.allowedOrigins).toEqual(['http://a.test', 'https://b.test']);
    expect(c.databaseSsl).toBe(true);
    expect(c.trustProxy).toBe(true);
  });
});
