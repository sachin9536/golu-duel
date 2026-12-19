/**
 * HTTP client for the same-origin JSON API. Sessions are HttpOnly cookies, so nothing here
 * stores tokens. Every response is validated before it reaches the UI; a missing endpoint
 * (404) or server failure becomes an error result, never fabricated data.
 */
import { z } from 'zod';
import { ACTION_IDS, ARENA_IDS, CHARACTER_IDS } from '@golu/combat-engine';
import { CAT_SKINS } from '@golu/shared';
import type {
  CustomTaunt,
  LeaderboardView,
  MatchDetail,
  MatchSummary,
  RoundResolutionView,
} from '@golu/shared';
import { isRecord } from '../lib/guards';

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; status: number; error: string; message: string };

const SlotSchema = z.union([z.literal(1), z.literal(2)]);

export const AuthUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  slot: SlotSchema,
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

const SettingsPatchSchema = z
  .object({
    reducedMotion: z.enum(['system', 'on', 'off']),
    masterMuted: z.boolean(),
    masterVolume: z.number().min(0).max(1),
    musicVolume: z.number().min(0).max(1),
    effectsVolume: z.number().min(0).max(1),
    dialogueVolume: z.number().min(0).max(1),
    catSkin: z.enum(CAT_SKINS),
    vibration: z.boolean(),
  })
  .partial();
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>;

export const ProfileSchema = z.object({
  displayName: z.string(),
  avatarId: z.string(),
  settings: z.unknown().transform((raw): SettingsPatch => {
    const parsed = SettingsPatchSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
    // Tolerate a partially invalid blob: keep whichever keys are individually valid.
    if (!isRecord(raw)) return {};
    const out: SettingsPatch = {};
    const rm = SettingsPatchSchema.shape.reducedMotion.safeParse(raw.reducedMotion);
    if (rm.success) out.reducedMotion = rm.data;
    const mm = SettingsPatchSchema.shape.masterMuted.safeParse(raw.masterMuted);
    if (mm.success) out.masterMuted = mm.data;
    const ms = SettingsPatchSchema.shape.masterVolume.safeParse(raw.masterVolume);
    if (ms.success) out.masterVolume = ms.data;
    const cs = SettingsPatchSchema.shape.catSkin.safeParse(raw.catSkin);
    if (cs.success) out.catSkin = cs.data;
    const mv = SettingsPatchSchema.shape.musicVolume.safeParse(raw.musicVolume);
    if (mv.success) out.musicVolume = mv.data;
    const ev = SettingsPatchSchema.shape.effectsVolume.safeParse(raw.effectsVolume);
    if (ev.success) out.effectsVolume = ev.data;
    const dv = SettingsPatchSchema.shape.dialogueVolume.safeParse(raw.dialogueVolume);
    if (dv.success) out.dialogueVolume = dv.data;
    const vb = SettingsPatchSchema.shape.vibration.safeParse(raw.vibration);
    if (vb.success) out.vibration = vb.data;
    return out;
  }),
});
export type Profile = z.infer<typeof ProfileSchema>;

export interface ProfilePatch {
  displayName?: string;
  avatarId?: string;
  settings?: SettingsPatch;
}

const TauntSchema = z.object({
  id: z.string(),
  text: z.string(),
  enabled: z.boolean(),
  createdAt: z.string(),
});
const TauntListSchema = z
  .union([
    z.object({ taunts: z.array(TauntSchema) }).transform((v) => v.taunts),
    z.array(TauntSchema),
  ])
  .transform((v): CustomTaunt[] => v);
const TauntOneSchema = z
  .union([z.object({ taunt: TauntSchema }).transform((v) => v.taunt), TauntSchema])
  .transform((v): CustomTaunt => v);

const ActionCountsSchema = z.partialRecord(z.enum(ACTION_IDS), z.number());
const SummarySchema = z.object({
  matchId: z.string(),
  status: z.enum(['setup', 'active', 'completed', 'abandoned']),
  endReason: z.enum(['knockout', 'draw', 'forfeit', 'cancelled']).nullable(),
  winnerSlot: SlotSchema.nullable(),
  isDraw: z.boolean(),
  rounds: z.number(),
  durationSeconds: z.number().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  players: z.array(
    z.object({
      slot: SlotSchema,
      userId: z.string(),
      displayName: z.string(),
      characterId: z.enum(CHARACTER_IDS).nullable(),
      finalHealth: z.number().nullable(),
      damageDealt: z.number(),
      damageReceived: z.number(),
      actionCounts: ActionCountsSchema,
    }),
  ),
  arenaId: z.enum(ARENA_IDS).nullable().default(null),
});

function isResolutionLike(v: unknown): v is RoundResolutionView {
  return (
    isRecord(v) &&
    typeof v.round === 'number' &&
    Array.isArray(v.events) &&
    v.events.every((e) => isRecord(e) && typeof e.type === 'string') &&
    Array.isArray(v.dialogue)
  );
}
const ResolutionSchema = z.custom<RoundResolutionView>(isResolutionLike);

const MatchListSchema = z
  .union([
    z.object({ matches: z.array(SummarySchema) }).transform((v) => v.matches),
    z.array(SummarySchema),
  ])
  .transform((v): MatchSummary[] => v);
const DetailBody = SummarySchema.extend({ roundLog: z.array(ResolutionSchema) });
const MatchDetailSchema = z
  .union([z.object({ match: DetailBody }).transform((v) => v.match), DetailBody])
  .transform((v): MatchDetail => v);

const LeaderboardBody = z.object({
  players: z.array(
    z.object({
      userId: z.string(),
      displayName: z.string(),
      slot: SlotSchema,
      wins: z.number(),
      losses: z.number(),
      draws: z.number(),
      totalMatches: z.number(),
      winPercentage: z.number(),
      longestWinStreak: z.number(),
      currentWinStreak: z.number(),
      totalDamageDealt: z.number(),
      favouriteCharacter: z.enum(CHARACTER_IDS).nullable(),
      mostUsedSpecial: z.enum(ACTION_IDS).nullable(),
    }),
  ),
  totalCompletedMatches: z.number(),
});
const LeaderboardSchema = z
  .union([
    z.object({ leaderboard: LeaderboardBody }).transform((v) => v.leaderboard),
    LeaderboardBody,
  ])
  .transform((v): LeaderboardView => v);

const ProfileEnvelope = z.object({ profile: ProfileSchema });
const UserEnvelope = z.object({ user: AuthUserSchema });

export type FetchImpl = typeof fetch;

function friendly(status: number, error: string): string {
  if (status === 401 && error === 'invalid_credentials') return 'Wrong username or password.';
  if (status === 429) return 'Too many attempts. Please wait a few minutes before trying again.';
  if (status === 401) return 'Your session has ended. Please sign in again.';
  if (status === 404) return 'This feature is not available on the server yet.';
  if (status === 400) return 'The server rejected that request. Please check what you entered.';
  if (status === 0) return 'Cannot reach the server. Check your connection and try again.';
  return 'Something went wrong on the server. Please try again.';
}

export interface Api {
  login: (username: string, password: string) => Promise<ApiResult<AuthUser>>;
  logout: () => Promise<ApiResult<null>>;
  me: () => Promise<ApiResult<AuthUser>>;
  getProfile: () => Promise<ApiResult<Profile>>;
  patchProfile: (patch: ProfilePatch) => Promise<ApiResult<Profile>>;
  listTaunts: () => Promise<ApiResult<CustomTaunt[]>>;
  createTaunt: (text: string) => Promise<ApiResult<CustomTaunt>>;
  updateTaunt: (
    id: string,
    patch: { text?: string; enabled?: boolean },
  ) => Promise<ApiResult<CustomTaunt>>;
  deleteTaunt: (id: string) => Promise<ApiResult<null>>;
  listMatches: (limit?: number, before?: string) => Promise<ApiResult<MatchSummary[]>>;
  getMatch: (id: string) => Promise<ApiResult<MatchDetail>>;
  getStats: () => Promise<ApiResult<LeaderboardView>>;
}

export function createApi(fetchImpl: FetchImpl = (...a) => fetch(...a)): Api {
  async function call<T>(
    method: string,
    path: string,
    body: unknown,
    schema: z.ZodType<T> | null,
  ): Promise<ApiResult<T | null>> {
    let res: Response;
    try {
      res = await fetchImpl(path, {
        method,
        credentials: 'same-origin',
        headers:
          body === undefined
            ? { Accept: 'application/json' }
            : { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      return { ok: false, status: 0, error: 'network', message: friendly(0, 'network') };
    }
    let json: unknown = null;
    if (res.status !== 204) {
      try {
        json = await res.json();
      } catch {
        json = null;
      }
    }
    if (!res.ok) {
      const error = isRecord(json) && typeof json.error === 'string' ? json.error : 'error';
      return { ok: false, status: res.status, error, message: friendly(res.status, error) };
    }
    if (schema === null) return { ok: true, data: null };
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return {
        ok: false,
        status: res.status,
        error: 'bad_response',
        message: 'The server sent an unexpected response.',
      };
    }
    return { ok: true, data: parsed.data };
  }

  /** Narrows `ApiResult<T | null>` for endpoints that always have a schema. */
  async function get<T>(
    method: string,
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
  ): Promise<ApiResult<T>> {
    const r = await call(method, path, body, schema);
    if (!r.ok) return r;
    if (r.data === null) {
      return {
        ok: false,
        status: 200,
        error: 'bad_response',
        message: 'The server sent an unexpected response.',
      };
    }
    return { ok: true, data: r.data };
  }

  async function none(method: string, path: string, body?: unknown): Promise<ApiResult<null>> {
    const r = await call(method, path, body, null);
    return r.ok ? { ok: true, data: null } : r;
  }

  const user = UserEnvelope.transform((v) => v.user);
  const profile = ProfileEnvelope.transform((v) => v.profile);

  return {
    login: (username, password) => get('POST', '/api/auth/login', { username, password }, user),
    logout: () => none('POST', '/api/auth/logout'),
    me: () => get('GET', '/api/auth/me', undefined, user),
    getProfile: () => get('GET', '/api/profile', undefined, profile),
    patchProfile: (patch) => get('PATCH', '/api/profile', patch, profile),
    listTaunts: () => get('GET', '/api/taunts', undefined, TauntListSchema),
    createTaunt: (text) => get('POST', '/api/taunts', { text }, TauntOneSchema),
    updateTaunt: (id, patch) =>
      get('PATCH', `/api/taunts/${encodeURIComponent(id)}`, patch, TauntOneSchema),
    deleteTaunt: (id) => none('DELETE', `/api/taunts/${encodeURIComponent(id)}`),
    listMatches: (limit = 20, before) => {
      const q = new URLSearchParams({ limit: String(limit) });
      if (before !== undefined) q.set('before', before);
      return get('GET', `/api/matches?${q.toString()}`, undefined, MatchListSchema);
    },
    getMatch: (id) =>
      get('GET', `/api/matches/${encodeURIComponent(id)}`, undefined, MatchDetailSchema),
    getStats: () => get('GET', '/api/stats', undefined, LeaderboardSchema),
  };
}
