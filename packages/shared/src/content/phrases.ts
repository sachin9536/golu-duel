/**
 * Personalised phrase catalogue (docs/PERSONALIZATION.md). Edit text here — never in components.
 * Phrase text is preserved exactly as supplied by the players.
 */

export type PhraseCategory =
  | 'taunt'
  | 'attack'
  | 'defence'
  | 'dodge'
  | 'counter'
  | 'summon'
  | 'victory'
  | 'defeat'
  | 'contextual';

/** Stable server-derived trigger IDs. The UI reacts to these, never to display text. */
export const DIALOGUE_TRIGGERS = [
  'COUNTERSPELL_SUCCESS',
  'BANKA_YADAV_CAST',
  'DODGE_USED',
  'ATTACK_WAS_DODGED',
  'LALLU_SHIELD_RAISED',
  'OPPONENT_LALLU_SHIELD',
  'BILLI_SUMMON_RESOLVED',
  'KHUSHI_MANA_STOLEN',
  'MATCH_WON',
  'MATCH_LOST',
  // rules 2.0.0 contextual triggers
  'PREDICTION_CORRECT',
  'PREDICTION_WRONG',
  'DECOY_TRIGGERED',
  'FAKE_ULTIMATE_PUNISH',
  'SPELL_REFLECTED',
  'CHARACTER_ULTIMATE_CAST',
  'ROUND_EVENT_ANNOUNCED',
  'COMEBACK',
  'ARENA_INTRO',
  // rules 2.1.0 contextual triggers
  'HAZARD_WARNING',
  'HAZARD_TRIGGERED',
  'COMBO_TRIGGERED',
  'SUDDEN_DEATH',
  'TURN_TIMEOUT',
] as const;
export type DialogueTriggerId = (typeof DIALOGUE_TRIGGERS)[number];

export const ANIMATION_IDS = [
  'point_comic_pink',
  'banka_charge',
  'golden_bubble',
  'smoke_portal',
  'counter_gesture',
  'pink_sparkle',
  'billi_appear',
  'coins_fly',
  'broken_hearts',
  'sigh',
  'cheer',
] as const;
export type AnimationId = (typeof ANIMATION_IDS)[number];

export interface PhraseConfig {
  id: string;
  text: string;
  category: PhraseCategory;
  /** Null for manual-only taunts. */
  triggerEvent: DialogueTriggerId | null;
  animationId: AnimationId | null;
  /** Optional local audio asset ID (see apps/web/public/audio/manifest.json). */
  audioAssetId: string | null;
  enabled: boolean;
  /** Higher wins when several automatic lines qualify for the same player in one round. */
  priority: number;
  /** Can be picked manually from the taunt menu (cosmetic only). */
  manual: boolean;
  /** One of the nine required phrases from PERSONALIZATION.md §2. */
  required: boolean;
}

export const PHRASES = [
  {
    id: 'pagal_wagal',
    text: 'pagal wagal ho kya',
    category: 'taunt',
    triggerEvent: 'ATTACK_WAS_DODGED',
    animationId: 'point_comic_pink',
    audioAssetId: 'pagal_wagal',
    enabled: true,
    priority: 30,
    manual: true,
    required: true,
  },
  {
    id: 'banka_yadav_attack',
    text: 'banka yadav attack!',
    category: 'attack',
    triggerEvent: 'BANKA_YADAV_CAST',
    animationId: 'banka_charge',
    audioAssetId: 'banka_yadav_attack',
    enabled: true,
    priority: 90,
    manual: false,
    required: true,
  },
  {
    id: 'lallu_defence',
    text: 'Lallu Defence Manipulator',
    category: 'defence',
    triggerEvent: 'LALLU_SHIELD_RAISED',
    animationId: 'golden_bubble',
    audioAssetId: 'lallu_defence',
    enabled: true,
    priority: 60,
    manual: false,
    required: true,
  },
  {
    id: 'dosto_bahar',
    text: 'dosto ke sath hu, bahar hu',
    category: 'dodge',
    triggerEvent: 'DODGE_USED',
    animationId: 'smoke_portal',
    audioAssetId: 'dosto_bahar',
    enabled: true,
    priority: 70,
    manual: false,
    required: true,
  },
  {
    id: 'beheni_pagali',
    text: 'beheni pagali hai tumhari',
    category: 'counter',
    triggerEvent: 'COUNTERSPELL_SUCCESS',
    animationId: 'counter_gesture',
    audioAssetId: 'beheni_pagali',
    enabled: true,
    priority: 100,
    manual: false,
    required: true,
  },
  {
    id: 'shagun_naam',
    text: 'shagun to ladki wala naam hai',
    category: 'contextual',
    triggerEvent: null,
    animationId: 'pink_sparkle',
    audioAssetId: 'shagun_naam',
    enabled: true,
    priority: 10,
    manual: true,
    required: true,
  },
  {
    id: 'billi_dila_do',
    text: 'bbby billi dila do',
    category: 'summon',
    triggerEvent: 'BILLI_SUMMON_RESOLVED',
    animationId: 'billi_appear',
    audioAssetId: 'billi_dila_do',
    enabled: true,
    priority: 75,
    manual: false,
    required: true,
  },
  {
    id: 'khushi_paise',
    text: 'khushi bhut paise wali hai',
    category: 'attack',
    triggerEvent: 'KHUSHI_MANA_STOLEN',
    animationId: 'coins_fly',
    audioAssetId: 'khushi_paise',
    enabled: true,
    priority: 72,
    manual: false,
    required: true,
  },
  {
    id: 'birthday_bhul_gya',
    text: 'birthday bhul gya',
    category: 'taunt',
    triggerEvent: null,
    animationId: 'broken_hearts',
    audioAssetId: 'birthday_bhul_gya',
    enabled: true,
    priority: 10,
    manual: true,
    required: true,
  },
  {
    id: 'arey_yaar_shield',
    text: 'Arey yaar, phir shield?',
    category: 'contextual',
    triggerEvent: 'OPPONENT_LALLU_SHIELD',
    animationId: 'sigh',
    audioAssetId: null,
    enabled: true,
    priority: 40,
    manual: false,
    required: false,
  },
  {
    id: 'prediction_correct',
    text: 'Maine kaha tha na!',
    category: 'contextual',
    triggerEvent: 'PREDICTION_CORRECT',
    animationId: 'pink_sparkle',
    audioAssetId: null,
    enabled: true,
    priority: 42,
    manual: false,
    required: false,
  },
  {
    id: 'prediction_wrong',
    text: 'Arey, galat guess!',
    category: 'contextual',
    triggerEvent: 'PREDICTION_WRONG',
    animationId: 'sigh',
    audioAssetId: null,
    enabled: true,
    priority: 25,
    manual: false,
    required: false,
  },
  {
    id: 'decoy_triggered',
    text: 'Dhokha khaa gaye!',
    category: 'contextual',
    triggerEvent: 'DECOY_TRIGGERED',
    animationId: 'point_comic_pink',
    audioAssetId: null,
    enabled: true,
    priority: 45,
    manual: false,
    required: false,
  },
  {
    id: 'fake_ultimate_punish',
    text: 'Ultimate? Bluff tha bhai!',
    category: 'attack',
    triggerEvent: 'FAKE_ULTIMATE_PUNISH',
    animationId: 'point_comic_pink',
    audioAssetId: null,
    enabled: true,
    priority: 55,
    manual: false,
    required: false,
  },
  {
    id: 'spell_reflected',
    text: 'Wapas le lo apna jaadu!',
    category: 'counter',
    triggerEvent: 'SPELL_REFLECTED',
    animationId: 'counter_gesture',
    audioAssetId: null,
    enabled: true,
    priority: 80,
    manual: false,
    required: false,
  },
  {
    id: 'character_ultimate',
    text: 'Ab dikhata hu asli power!',
    category: 'attack',
    triggerEvent: 'CHARACTER_ULTIMATE_CAST',
    animationId: 'banka_charge',
    audioAssetId: null,
    enabled: true,
    priority: 85,
    manual: false,
    required: false,
  },
  {
    id: 'round_event_announced',
    text: 'Ooh, kuch naya ho raha hai!',
    category: 'contextual',
    triggerEvent: 'ROUND_EVENT_ANNOUNCED',
    animationId: 'pink_sparkle',
    audioAssetId: null,
    enabled: true,
    priority: 20,
    manual: false,
    required: false,
  },
  {
    id: 'comeback',
    text: 'Abhi picture baaki hai!',
    category: 'contextual',
    triggerEvent: 'COMEBACK',
    animationId: 'cheer',
    audioAssetId: null,
    enabled: true,
    priority: 50,
    manual: false,
    required: false,
  },
  {
    id: 'arena_intro',
    text: 'Arena ka mood set hai!',
    category: 'contextual',
    triggerEvent: 'ARENA_INTRO',
    animationId: 'pink_sparkle',
    audioAssetId: null,
    enabled: true,
    priority: 15,
    manual: false,
    required: false,
  },
  {
    id: 'hazard_warning',
    text: 'Arre, kuch gadbad hone wali hai!',
    category: 'contextual',
    triggerEvent: 'HAZARD_WARNING',
    animationId: 'sigh',
    audioAssetId: null,
    enabled: true,
    priority: 18,
    manual: false,
    required: false,
  },
  {
    id: 'hazard_triggered',
    text: 'Ye kya ho gaya!',
    category: 'contextual',
    triggerEvent: 'HAZARD_TRIGGERED',
    animationId: 'pink_sparkle',
    audioAssetId: null,
    enabled: true,
    priority: 19,
    manual: false,
    required: false,
  },
  {
    id: 'combo_triggered',
    text: 'Combo laga diya!',
    category: 'contextual',
    triggerEvent: 'COMBO_TRIGGERED',
    animationId: 'cheer',
    audioAssetId: null,
    enabled: true,
    priority: 40,
    manual: false,
    required: false,
  },
  {
    id: 'sudden_death',
    text: 'Ab to aar ya paar!',
    category: 'contextual',
    triggerEvent: 'SUDDEN_DEATH',
    animationId: 'banka_charge',
    audioAssetId: null,
    enabled: true,
    priority: 55,
    manual: false,
    required: false,
  },
  {
    id: 'turn_timeout',
    text: 'Soch hi rahe the...',
    category: 'contextual',
    triggerEvent: 'TURN_TIMEOUT',
    animationId: 'sigh',
    audioAssetId: null,
    enabled: true,
    priority: 45,
    manual: false,
    required: false,
  },
  {
    id: 'victory_rematch',
    text: 'Rematch karein?',
    category: 'victory',
    triggerEvent: 'MATCH_WON',
    animationId: 'cheer',
    audioAssetId: null,
    enabled: true,
    priority: 110,
    manual: false,
    required: false,
  },
  {
    id: 'defeat_sorry',
    text: 'Achha baba sorry',
    category: 'defeat',
    triggerEvent: 'MATCH_LOST',
    animationId: 'broken_hearts',
    audioAssetId: null,
    enabled: true,
    priority: 110,
    manual: false,
    required: false,
  },
] as const satisfies readonly PhraseConfig[];

export type PhraseId = (typeof PHRASES)[number]['id'];

export const PHRASE_BY_ID: ReadonlyMap<string, PhraseConfig> = new Map(
  (PHRASES as readonly PhraseConfig[]).map((p) => [p.id, p]),
);

export const MANUAL_PHRASE_IDS: readonly string[] = (PHRASES as readonly PhraseConfig[])
  .filter((p) => p.manual && p.enabled)
  .map((p) => p.id);

/**
 * Generic optional sample lines (PERSONALIZATION.md §3). These are NOT personal facts. They are
 * copied into each player's own editable custom-taunt list the first time it is loaded, so they
 * can be edited, disabled or deleted in Settings.
 */
export const SAMPLE_TAUNTS: readonly string[] = [
  'Sorry bol do',
  'Aaj tumhari galti hai',
  'Skill issue detected',
  'Plot armour activated',
  'Achha baba sorry',
  'Ab toh gaya tu',
  'Rematch karein?',
];

export const CUSTOM_TAUNT_MAX_LENGTH = 100;
export const CUSTOM_TAUNT_MAX_COUNT = 30;
