/** Original emoji avatars. IDs satisfy the server rule /^[a-z0-9_-]{1,32}$/. */
export interface AvatarOption {
  id: string;
  glyph: string;
  label: string;
}

export const AVATARS: readonly AvatarOption[] = [
  { id: 'star', glyph: '⭐', label: 'Star' },
  { id: 'moon', glyph: '🌙', label: 'Moon' },
  { id: 'flame', glyph: '🔥', label: 'Flame' },
  { id: 'cat', glyph: '🐱', label: 'Cat' },
  { id: 'crown', glyph: '👑', label: 'Crown' },
  { id: 'leaf', glyph: '🍃', label: 'Leaf' },
  { id: 'gem', glyph: '💎', label: 'Gem' },
  { id: 'rocket', glyph: '🚀', label: 'Rocket' },
];

const FALLBACK: AvatarOption = { id: 'star', glyph: '⭐', label: 'Star' };

export function avatarFor(id: string | null | undefined): AvatarOption {
  return AVATARS.find((a) => a.id === id) ?? AVATARS[0] ?? FALLBACK;
}
