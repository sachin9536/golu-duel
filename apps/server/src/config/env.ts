import { z } from 'zod';

const booleanFromEnv = z
  .enum(['true', 'false', ''])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v === 'true'));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().optional(),
  DATABASE_SSL: z.string().optional(),
  DATABASE_SSL_CA: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  APP_ORIGIN: z.string().optional(),
  COOKIE_SECURE: booleanFromEnv,
  TRUST_PROXY: booleanFromEnv,
});

export interface DbConfig {
  databaseUrl: string;
  /** true -> TLS with certificate verification; false -> plain connection. */
  databaseSsl: boolean;
  /** Optional PEM CA certificate (e.g. Supabase's root CA) used to verify the DB server. */
  databaseSslCa?: string;
}

export interface AppConfig extends DbConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  /** Exact browser origins allowed for API calls and Socket.IO handshakes. */
  allowedOrigins: string[];
  sessionSecret: string;
  cookieSecure: boolean;
  trustProxy: boolean;
}

/**
 * Normalises APP_ORIGIN entries to canonical origins (no path, no trailing slash). A malformed
 * entry fails fast instead of silently 403-ing every login and socket handshake.
 */
export function parseOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0)
    .map((o) => {
      let url: URL;
      try {
        url = new URL(o);
      } catch {
        throw new Error(`APP_ORIGIN entry is not a valid URL: ${o}`);
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`APP_ORIGIN entry must be http(s): ${o}`);
      }
      return url.origin;
    });
}

function parseSsl(value: string | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === 'require';
}

/** Accepts a PEM given directly or with literal "\\n" escapes (single-line env var UIs). */
function parseCa(value: string | undefined): string | undefined {
  const v = (value ?? '').trim();
  if (v === '') return undefined;
  return v.includes('\\n') ? v.replaceAll('\\n', '\n') : v;
}

/** Loads only the database settings (used by the migration and accounts CLIs). */
export function loadDbConfig(env: NodeJS.ProcessEnv = process.env): DbConfig {
  const parsed = EnvSchema.parse(env);
  if (!parsed.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }
  return {
    databaseUrl: parsed.DATABASE_URL,
    databaseSsl: parseSsl(parsed.DATABASE_SSL),
    databaseSslCa: parseCa(parsed.DATABASE_SSL_CA),
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);
  const isProd = parsed.NODE_ENV === 'production';
  const secret = parsed.SESSION_SECRET ?? '';
  if (secret.length < 32) {
    throw new Error('SESSION_SECRET is required and must be at least 32 characters');
  }
  if (!parsed.DATABASE_URL && parsed.NODE_ENV !== 'test') {
    throw new Error('DATABASE_URL is required');
  }
  if (isProd && (parsed.APP_ORIGIN ?? '').trim() === '') {
    throw new Error('APP_ORIGIN is required in production');
  }
  const allowedOrigins = parseOrigins(parsed.APP_ORIGIN ?? 'http://localhost:5273');
  if (allowedOrigins.length === 0) {
    throw new Error('APP_ORIGIN must contain at least one origin');
  }
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL ?? '',
    databaseSsl: parseSsl(parsed.DATABASE_SSL),
    databaseSslCa: parseCa(parsed.DATABASE_SSL_CA),
    sessionSecret: secret,
    allowedOrigins,
    cookieSecure: parsed.COOKIE_SECURE ?? isProd,
    trustProxy: parsed.TRUST_PROXY ?? false,
  };
}
