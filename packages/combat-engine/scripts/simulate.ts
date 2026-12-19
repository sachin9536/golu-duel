/**
 * Deterministic balance simulator for rules 2.1.0 (docs/UPGRADE_BALANCE.md).
 *
 * Run: npm run simulate -w @golu/combat-engine -- [--matches N] [--seed S] [--arena ID]
 *      [--mode standard|quick|both] [--json]
 *  or: node --conditions=@golu/source --import tsx packages/combat-engine/scripts/simulate.ts
 *
 * Heuristic bots (greedy, defensive, predicting/bluffing) play the real engine flow. All randomness
 * comes from seeded sources, so identical arguments always give identical output. These are
 * heuristic bots, not human players.
 */
import {
  ACTIONS,
  ACTION_CATEGORIES,
  ACTION_IDS,
  ARENA_POOL,
  CHARACTER_IDS,
  DEFAULT_SPELLBOOKS,
  DRAFT_POOL,
  PREDICTION,
  createInitialState,
  createSeededRandom,
  getActionAvailability,
  resolveRound,
  startNextRound,
  validateAction,
} from '../src/index.js';
import type {
  ActionCategory,
  ActionId,
  ArenaId,
  CharacterId,
  CombatEvent,
  MatchMode,
  MatchState,
  PlayerIndex,
  RandomSource,
  SubmittedAction,
} from '../src/index.js';

const ROUND_CAP = 40;
const BOT_STYLES = ['greedy', 'defensive', 'predictor'] as const;
type BotStyle = (typeof BOT_STYLES)[number];

/** Seeded float in [0,1) built on the engine's integer source. */
function nextFloat(rng: RandomSource): number {
  return rng.nextInt(1_000_000) / 1_000_000;
}

type DraftKind = 'default' | 'biased';

/**
 * Deterministic style-biased draft: rank the draft pool by a style weight (ties broken by pool order)
 * and take the top seven. Greedy wants damage, defensive wants shields and escapes, predictor wants
 * tricks and utility.
 */
function draftBiased(style: BotStyle): readonly ActionId[] {
  const weight = (id: ActionId): number => {
    const c = ACTIONS[id];
    if (style === 'greedy')
      return c.baseDamage + c.manaSteal * 2 + (c.appliesStatus !== null ? 3 : 0);
    if (style === 'defensive') {
      return (
        (c.shield?.amount ?? 0) +
        c.selfHeal +
        (['dodge', 'counterspell', 'spell_reflection'].includes(id) ? 12 : 0)
      );
    }
    return (
      (['decoy_spell', 'fake_ultimate', 'khushi_steal', 'billi_summon', 'counterspell'].includes(id)
        ? 20
        : 0) +
      c.baseDamage / 2
    );
  };
  return DRAFT_POOL.map((id, i) => ({ id, i, w: weight(id) }))
    .sort((a, b) => b.w - a.w || a.i - b.i)
    .slice(0, 7)
    .map((x) => x.id);
}

function draftLoadout(char: CharacterId, style: BotStyle, kind: DraftKind): readonly ActionId[] {
  return kind === 'default' ? DEFAULT_SPELLBOOKS[char] : draftBiased(style);
}

interface BotMemory {
  /** Opponent category counts over the match so far. */
  seen: Record<ActionCategory, number>;
  lastOpp: ActionCategory | null;
}

function newMemory(): BotMemory {
  return { seen: { attack: 0, defence: 0, utility: 0, ultimate: 0 }, lastOpp: null };
}

function guessCategory(mem: BotMemory, rng: RandomSource): ActionCategory {
  const total = ACTION_CATEGORIES.reduce((n, c) => n + mem.seen[c] + 1, 0);
  let roll = nextFloat(rng) * total;
  for (const c of ACTION_CATEGORIES) {
    roll -= mem.seen[c] + 1;
    if (roll < 0) return c;
  }
  return 'attack';
}

function scoreAction(
  state: MatchState,
  me: PlayerIndex,
  actionId: ActionId,
  style: BotStyle,
  attackBelief: number,
): number {
  const cfg = ACTIONS[actionId];
  const self = state.players[me];
  const opp = state.players[me === 0 ? 1 : 0];
  const lowHealth = self.health <= 40 ? 1 : 0;
  let value = 0;
  if (cfg.targetsOpponent) {
    value += cfg.baseDamage;
    value += cfg.healOnHit * 0.5 + cfg.manaSteal * 2;
    if (cfg.appliesStatus !== null) value += 3;
    if (opp.health <= cfg.baseDamage) value += 25;
    if (cfg.soakedBonus > 0 && opp.statuses.some((s) => s.id === 'soaked')) {
      value += cfg.soakedBonus;
    }
  }
  value += cfg.selfHeal * (1 + lowHealth) * (self.health < 85 ? 1 : 0.2);
  if (cfg.shield !== null) value += cfg.shield.amount * 0.6 * (0.4 + attackBelief);
  if (actionId === 'dodge') value += 16 * attackBelief;
  if (actionId === 'counterspell') value += 14 * attackBelief;
  if (actionId === 'spell_reflection') value += 15 * attackBelief;
  if (actionId === 'billi_summon') value += 6;
  if (actionId === 'decoy_spell') value += 5;
  if (actionId === 'fake_ultimate') value += 8;
  if (actionId === 'khushi_steal') value += 4;
  // Survival awareness: when one more hit could be lethal, defence and healing become urgent.
  const threat = 20 + (opp.ultimateCharge >= 100 ? 16 : 0);
  const inDanger = self.health <= threat + 8 ? 1 : 0;
  if (inDanger === 1) {
    if (actionId === 'dodge' || actionId === 'counterspell' || actionId === 'spell_reflection') {
      value += 14 * attackBelief;
    }
    if (cfg.shield !== null) value += 8;
    if (cfg.selfHeal > 0) value += cfg.selfHeal;
  }
  // Keep a defensive reserve when the opponent can threaten us.
  if (self.mana - cfg.manaCost < 2 && cfg.manaCost > 0) value -= 3;
  if (style === 'predictor' && actionId === 'decoy_spell') value += 6;
  if (style === 'predictor' && actionId === 'fake_ultimate') value += 6;
  if (style === 'defensive' && (actionId === 'billi_summon' || actionId === 'decoy_spell')) {
    value += 4;
  }
  value -= cfg.manaCost * 1.5;
  if (cfg.category === 'ultimate' && actionId !== 'titans_bulwark') value += 14;
  if (style === 'greedy' && cfg.targetsOpponent) value *= 1.3;
  if (style === 'defensive' && !cfg.targetsOpponent) value *= 1.4 + lowHealth * 0.4;
  if (style === 'defensive' && cfg.targetsOpponent) value *= 0.85;
  return value;
}

function chooseAction(
  state: MatchState,
  me: PlayerIndex,
  style: BotStyle,
  mem: BotMemory,
  rng: RandomSource,
): SubmittedAction {
  const oppSeen = mem.seen.attack + mem.seen.ultimate;
  const oppTotal = oppSeen + mem.seen.defence + mem.seen.utility;
  const attackBelief = oppTotal === 0 ? 0.5 : (oppSeen + 1) / (oppTotal + 2);
  let avail = getActionAvailability(state, me).filter((a) => a.available);
  if (state.suddenDeath) {
    // Sudden death at 1 health is a pure mind game: mix attacking, trap defences (counter or
    // reflect punish an attacker) and plain safe defence, so ties are not forced by the bot.
    const roll = nextFloat(rng);
    const isAttack = (id: ActionId): boolean => ACTIONS[id].targetsOpponent;
    const isTrap = (id: ActionId): boolean => id === 'counterspell' || id === 'spell_reflection';
    const isSafe = (id: ActionId): boolean =>
      id === 'dodge' || ACTIONS[id].shield !== null || isTrap(id);
    const pick = roll < 0.4 ? isAttack : roll < 0.7 ? isTrap : isSafe;
    const filtered = avail.filter((a) => pick(a.actionId));
    if (filtered.length > 0) avail = filtered;
  }
  let best: ActionId = 'dodge';
  let bestScore = -Infinity;
  for (const a of avail) {
    // Multiplicative noise keeps bots from being perfectly predictable.
    const s = scoreAction(state, me, a.actionId, style, attackBelief);
    const noisy = s > 0 ? s * (0.55 + nextFloat(rng) * 0.9) : s + nextFloat(rng) * 4;
    if (noisy > bestScore) {
      bestScore = noisy;
      best = a.actionId;
    }
  }
  const action: SubmittedAction = { actionId: best };
  if (style === 'predictor' && nextFloat(rng) < 0.6) {
    const withPrediction: SubmittedAction = { actionId: best, prediction: guessCategory(mem, rng) };
    if (validateAction(state, me, withPrediction).ok) return withPrediction;
  }
  return action;
}

interface Tally {
  matches: number;
  winsA: number;
  winsB: number;
  draws: number;
  capped: number;
  rounds: number[];
}

interface GlobalStats {
  actionPicks: Partial<Record<ActionId, number>>;
  totalActions: number;
  ultimateUses: number;
  matchesWithUltimate: number;
  matches: number;
  predAttempts: number;
  predCorrect: number;
  predFoiled: number;
  events: Record<string, number>;
  hazards: Record<string, number>;
  combos: Record<string, number>;
  comboBonus: number;
  suddenDeaths: number;
  eventRounds: number;
  roundsTotal: number;
}

function newTally(): Tally {
  return { matches: 0, winsA: 0, winsB: 0, draws: 0, capped: 0, rounds: [] };
}

function record(tally: Tally, winner: PlayerIndex | null, rounds: number, capped: boolean): void {
  tally.matches++;
  if (winner === 0) tally.winsA++;
  else if (winner === 1) tally.winsB++;
  else tally.draws++;
  if (capped) tally.capped++;
  tally.rounds.push(rounds);
}

function absorb(stats: GlobalStats, events: readonly CombatEvent[]): void {
  for (const e of events) {
    switch (e.type) {
      case 'ACTION_REVEALED':
        if (e.actionId === 'hesitate') break;
        stats.actionPicks[e.actionId] = (stats.actionPicks[e.actionId] ?? 0) + 1;
        stats.totalActions++;
        break;
      case 'ULTIMATE_SPENT':
        stats.ultimateUses++;
        break;
      case 'PREDICTION_RESOLVED':
        stats.predAttempts++;
        if (e.correct) stats.predCorrect++;
        if (e.foiledByDecoy) stats.predFoiled++;
        break;
      case 'ROUND_EVENT':
        stats.events[e.event.id] = (stats.events[e.event.id] ?? 0) + 1;
        break;
      case 'HAZARD_TRIGGERED':
        stats.hazards[e.hazardId] = (stats.hazards[e.hazardId] ?? 0) + 1;
        break;
      case 'COMBO_TRIGGERED':
        stats.combos[e.combo] = (stats.combos[e.combo] ?? 0) + 1;
        stats.comboBonus += e.bonus;
        break;
      case 'SUDDEN_DEATH':
        stats.suddenDeaths++;
        break;
      default:
        break;
    }
  }
}

interface MatchResult {
  winner: PlayerIndex | null;
  rounds: number;
  capped: boolean;
  usedUltimate: boolean;
  suddenDeath: boolean;
}

function playMatch(
  chars: readonly [CharacterId, CharacterId],
  arena: ArenaId,
  styles: readonly [BotStyle, BotStyle],
  seed: string,
  stats: GlobalStats,
  mode: MatchMode,
  kind: DraftKind,
): MatchResult {
  const matchRng = createSeededRandom(`${seed}|match`);
  const botRng = [createSeededRandom(`${seed}|bot0`), createSeededRandom(`${seed}|bot1`)] as const;
  const memory = [newMemory(), newMemory()] as const;
  let state = createInitialState(chars, {
    arenaId: arena,
    options: { mode },
    loadouts: [draftLoadout(chars[0], styles[0], kind), draftLoadout(chars[1], styles[1], kind)],
  });
  let usedUltimate = false;
  let capped = false;
  for (;;) {
    stats.roundsTotal++;
    if (state.roundEvent !== null) stats.eventRounds++;
    const a0 = chooseAction(state, 0, styles[0], memory[0], botRng[0]);
    const a1 = chooseAction(state, 1, styles[1], memory[1], botRng[1]);
    const res = resolveRound(state, [a0, a1], matchRng);
    absorb(stats, res.events);
    if (res.events.some((e) => e.type === 'ULTIMATE_SPENT')) usedUltimate = true;
    memory[0].seen[ACTIONS[a1.actionId].category]++;
    memory[1].seen[ACTIONS[a0.actionId].category]++;
    state = res.state;
    if (state.phase === 'finished') break;
    if (state.round >= ROUND_CAP) {
      capped = true;
      break;
    }
    const next = startNextRound(state, matchRng);
    absorb(stats, next.events);
    state = next.state;
  }
  let winner: PlayerIndex | null = null;
  if (state.outcome?.kind === 'win') winner = state.outcome.winner;
  else if (capped) {
    const [p0, p1] = state.players;
    if (p0.health !== p1.health) winner = p0.health > p1.health ? 0 : 1;
  }
  return { winner, rounds: state.round, capped, usedUltimate, suddenDeath: state.suddenDeath };
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  return v ?? fallback;
}

const pct = (x: number, d = 1): string => `${(x * 100).toFixed(d)}%`;
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
};
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

interface ModeReport {
  text: string;
  json: unknown;
  ok: boolean;
}

function runMode(mode: MatchMode): ModeReport {
  const matchesPerCell = Number(arg('matches', '400'));
  const seed = arg('seed', 'golu-v21');
  const onlyArena = arg('arena', '');
  const arenas = ARENA_POOL.filter((a) => onlyArena === '' || a === onlyArena);
  const stats: GlobalStats = {
    actionPicks: {},
    totalActions: 0,
    ultimateUses: 0,
    matchesWithUltimate: 0,
    matches: 0,
    predAttempts: 0,
    predCorrect: 0,
    predFoiled: 0,
    events: {},
    hazards: {},
    combos: {},
    comboBonus: 0,
    suddenDeaths: 0,
    eventRounds: 0,
    roundsTotal: 0,
  };
  const overall = newTally();
  const sdTally = newTally();
  let sdMatches = 0;
  const byKind: Record<DraftKind, Tally> = { default: newTally(), biased: newTally() };
  // key: `${a}|${b}` ordered; per arena: `${a}|${b}|${arena}`
  const ordered = new Map<string, Tally>();
  const byArena = new Map<string, Tally>();
  const get = (m: Map<string, Tally>, k: string): Tally => {
    let t = m.get(k);
    if (t === undefined) {
      t = newTally();
      m.set(k, t);
    }
    return t;
  };

  for (const a of CHARACTER_IDS) {
    for (const b of CHARACTER_IDS) {
      for (const arena of arenas) {
        for (let i = 0; i < matchesPerCell; i++) {
          // Bot styles cycle through all 9 ordered style pairs so every seat sees every style.
          const styles = [
            BOT_STYLES[i % 3] ?? 'greedy',
            BOT_STYLES[Math.floor(i / 3) % 3] ?? 'greedy',
          ] as const;
          // Spellbooks alternate every 9 matches: the default presets, then style-biased drafts.
          const kind: DraftKind = Math.floor(i / 9) % 2 === 0 ? 'default' : 'biased';
          const r = playMatch(
            [a, b],
            arena,
            styles,
            `${seed}|${mode}|${a}|${b}|${arena}|${i}`,
            stats,
            mode,
            kind,
          );
          stats.matches++;
          if (r.suddenDeath) {
            sdMatches++;
            record(sdTally, r.winner, r.rounds, r.capped);
          }
          record(byKind[kind], r.winner, r.rounds, r.capped);
          if (r.usedUltimate) stats.matchesWithUltimate++;
          for (const t of [
            overall,
            get(ordered, `${a}|${b}`),
            get(byArena, `${a}|${b}|${arena}`),
          ]) {
            record(t, r.winner, r.rounds, r.capped);
          }
        }
      }
    }
  }

  // Seat-neutral win rate of `a` against `b` (a < b alphabetical by CHARACTER_IDS order).
  const rate = (a: CharacterId, b: CharacterId, arena: ArenaId | null): number => {
    const sc = (x: CharacterId, y: CharacterId, flip: boolean): [number, number] => {
      const ts =
        arena === null ? [get(ordered, `${x}|${y}`)] : [get(byArena, `${x}|${y}|${arena}`)];
      let score = 0;
      let n = 0;
      for (const t of ts) {
        score += flip ? t.matches - (t.winsA + t.draws / 2) : t.winsA + t.draws / 2;
        n += t.matches;
      }
      return [score, n];
    };
    const [s1, n1] = sc(a, b, false);
    const [s2, n2] = sc(b, a, true);
    return (s1 + s2) / (n1 + n2);
  };

  interface PairRow {
    a: CharacterId;
    b: CharacterId;
    rate: number;
    arenas: Record<string, number>;
    maxShift: number;
    maxShiftArena: string;
  }
  const rows: PairRow[] = [];
  for (let i = 0; i < CHARACTER_IDS.length; i++) {
    for (let j = i + 1; j < CHARACTER_IDS.length; j++) {
      const a = CHARACTER_IDS[i];
      const b = CHARACTER_IDS[j];
      if (a === undefined || b === undefined) continue;
      const base = rate(a, b, null);
      const arenaRates: Record<string, number> = {};
      let maxShift = 0;
      let maxShiftArena = '';
      for (const arena of arenas) {
        const r = rate(a, b, arena);
        arenaRates[arena] = r;
        if (Math.abs(r - base) > maxShift) {
          maxShift = Math.abs(r - base);
          maxShiftArena = arena;
        }
      }
      rows.push({ a, b, rate: base, arenas: arenaRates, maxShift, maxShiftArena });
    }
  }

  const charRate = (c: CharacterId): number => {
    let s = 0;
    let n = 0;
    for (const o of CHARACTER_IDS) {
      if (o === c) continue;
      s += rate(c, o, null);
      n++;
    }
    return s / n;
  };
  const worstPair = rows.reduce((w, r) =>
    Math.abs(r.rate - 0.5) > Math.abs(w.rate - 0.5) ? r : w,
  );
  const worstShift = rows.reduce((w, r) => (r.maxShift > w.maxShift ? r : w));
  const med = median(overall.rounds);
  const avg = mean(overall.rounds);
  const pairOk = Math.max(worstPair.rate, 1 - worstPair.rate) <= 0.6;
  const shiftOk = worstShift.maxShift <= 0.1;
  const [lenLo, lenHi] = mode === 'quick' ? [4, 9] : [7, 12];
  const lenOk = med >= lenLo && med <= lenHi;

  const out: string[] = [];
  out.push(
    `Golu Duel balance simulation (rules 2.1.0, mode=${mode}, heuristic bots, not human players)`,
  );
  out.push(
    `seed="${seed}" matchesPerOrderedPairPerArena=${matchesPerCell} arenas=${arenas.length} total=${stats.matches} roundCap=${ROUND_CAP}`,
  );
  out.push(
    `spellbooks: first 9 of every 18 matches use the default presets, the next 9 use deterministic style-biased drafts of 7 pool actions`,
  );
  out.push(
    `bot styles: ${BOT_STYLES.join(', ')} (all 9 ordered style pairs cycled deterministically)`,
  );
  out.push('');
  out.push('Win rate per character, averaged over all opponents and arenas (seat-neutral):');
  for (const c of CHARACTER_IDS) out.push(`  ${c.padEnd(15)} ${pct(charRate(c))}`);
  out.push('');
  out.push('Win rate per pairing (row character vs column character), seat-neutral, all arenas:');
  out.push(`  ${''.padEnd(15)}${CHARACTER_IDS.map((c) => c.slice(0, 9).padStart(10)).join('')}`);
  for (const a of CHARACTER_IDS) {
    const cells = CHARACTER_IDS.map((b) => (a === b ? '-' : pct(rate(a, b, null))).padStart(10));
    out.push(`  ${a.padEnd(15)}${cells.join('')}`);
  }
  out.push('');
  out.push(
    'Per unordered pairing: aggregate rate for the first character, and largest arena shift:',
  );
  for (const r of rows) {
    out.push(
      `  ${r.a} vs ${r.b}: ${pct(r.rate)}  maxArenaShift=${(r.maxShift * 100).toFixed(1)}pp (${r.maxShiftArena})`,
    );
  }
  out.push('');
  out.push('Per pairing and arena (first character win rate):');
  out.push(`  ${'pairing'.padEnd(30)}${arenas.map((a) => a.slice(0, 9).padStart(10)).join('')}`);
  for (const r of rows) {
    out.push(
      `  ${`${r.a} v ${r.b}`.padEnd(30)}${arenas.map((a) => pct(r.arenas[a] ?? 0).padStart(10)).join('')}`,
    );
  }
  out.push('');
  out.push('Per arena (mean and median rounds, capped matches):');
  for (const arena of arenas) {
    const all: number[] = [];
    let capped = 0;
    for (const [k, t] of byArena) {
      if (k.endsWith(`|${arena}`)) {
        all.push(...t.rounds);
        capped += t.capped;
      }
    }
    out.push(
      `  ${arena.padEnd(16)} mean=${mean(all).toFixed(2)} median=${median(all)} capped=${capped}`,
    );
  }
  out.push('');
  out.push(
    `Match length: mean=${avg.toFixed(2)} median=${med} min=${Math.min(...overall.rounds)} max=${Math.max(...overall.rounds)} capped(${ROUND_CAP})=${overall.capped} draws=${overall.draws} (${pct(overall.draws / overall.matches)})`,
  );
  out.push(
    `Sudden death: entered in ${sdMatches} of ${stats.matches} matches (${pct(sdMatches / stats.matches)}); of those, draws ${sdTally.draws} (${pct(sdTally.draws / Math.max(1, sdMatches))}), decisive ${sdTally.matches - sdTally.draws}`,
  );
  out.push(
    `Draw rate by spellbook: default ${pct(byKind.default.draws / Math.max(1, byKind.default.matches))} (${byKind.default.matches} matches), biased ${pct(byKind.biased.draws / Math.max(1, byKind.biased.matches))} (${byKind.biased.matches} matches); median rounds default ${median(byKind.default.rounds)}, biased ${median(byKind.biased.rounds)}`,
  );
  out.push(
    `Hazards triggered: ${Object.entries(stats.hazards)
      .sort()
      .map(([k, n]) => `${k}=${n}`)
      .join(' ')}`,
  );
  out.push(
    `Combos triggered: ${Object.entries(stats.combos)
      .sort()
      .map(([k, n]) => `${k}=${n}`)
      .join(
        ' ',
      )} (${(Object.values(stats.combos).reduce((x, y) => x + y, 0) / stats.matches).toFixed(2)} per match, total bonus ${stats.comboBonus})`,
  );
  out.push(
    `Ultimates: ${stats.ultimateUses} uses in ${stats.matches} matches (${(stats.ultimateUses / stats.matches).toFixed(2)} per match); ${pct(stats.matchesWithUltimate / stats.matches)} of matches had at least one`,
  );
  out.push(
    `Prediction: ${stats.predAttempts} attempts (${(stats.predAttempts / stats.matches).toFixed(2)} per match), hit rate ${pct(stats.predCorrect / Math.max(1, stats.predAttempts))}, foiled by Decoy ${pct(stats.predFoiled / Math.max(1, stats.predAttempts))} (surcharge ${PREDICTION.surcharge} mana)`,
  );
  out.push(
    `Round events fired (event rounds ${stats.eventRounds} of ${stats.roundsTotal} rounds):`,
  );
  for (const [id, n] of Object.entries(stats.events).sort()) {
    out.push(
      `  ${id.padEnd(16)} ${n} (${pct(n / Math.max(1, stats.eventRounds))} of event rounds)`,
    );
  }
  out.push('Action pick rates (share of all actions taken):');
  for (const id of ACTION_IDS) {
    const n = stats.actionPicks[id] ?? 0;
    out.push(`  ${id.padEnd(18)} ${pct(n / Math.max(1, stats.totalActions), 2)}`);
  }
  out.push('');
  out.push(
    `TARGET pairing within 60/40 (aggregated over arenas): ${pairOk ? 'PASS' : 'FAIL'} (worst ${worstPair.a} vs ${worstPair.b} = ${pct(worstPair.rate)})`,
  );
  out.push(
    `TARGET arena shift <= 10pp: ${shiftOk ? 'PASS' : 'FAIL'} (worst ${worstShift.a} vs ${worstShift.b} in ${worstShift.maxShiftArena} = ${(worstShift.maxShift * 100).toFixed(1)}pp)`,
  );
  out.push(
    `TARGET median length ${lenLo}-${lenHi} rounds: ${lenOk ? 'PASS' : 'FAIL'} (median ${med}, mean ${avg.toFixed(2)})`,
  );

  return {
    text: out.join('\n'),
    json: { mode, seed, matchesPerCell, rows, stats, median: med, mean: avg, draws: overall.draws },
    ok: pairOk && shiftOk && lenOk,
  };
}

function main(): void {
  const modeArg = arg('mode', 'both');
  const modes: MatchMode[] =
    modeArg === 'standard' ? ['standard'] : modeArg === 'quick' ? ['quick'] : ['standard', 'quick'];
  const reports = modes.map((m) => runMode(m));
  if (process.argv.includes('--json')) {
    console.info(
      JSON.stringify(
        reports.map((r) => r.json),
        null,
        2,
      ),
    );
  } else {
    console.info(reports.map((r) => r.text).join('\n\n=====\n\n'));
  }
  if (!reports.every((r) => r.ok)) process.exitCode = 1;
}

main();
