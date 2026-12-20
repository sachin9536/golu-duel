/**
 * Editable text for the comic pop-up badges and the clash reveal (kept as data, not scattered in
 * components; COMBAT rules and numbers never live here). Personal catch-phrases are the owners'.
 */
export const POP_PHRASES = {
  counterspell: 'beheni pagali hai tumhari',
  dodge: 'dosto ke sath hu, bahar hu',
  manaSteal: 'khushi bhut paise wali hai',
  readLikeABook: 'READ LIKE A BOOK!',
  reflect: 'BOUNCED BACK!',
} as const;

export const CLASH_TEXT = {
  versus: 'VS',
  /** Shown for a player who ran out of the turn timer. */
  hesitate: 'HESITATE',
} as const;
