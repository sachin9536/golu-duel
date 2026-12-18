import { avatarFor } from '../../lib/avatars';

export function Avatar({ id, size = 40 }: { id: string | null | undefined; size?: number }) {
  const a = avatarFor(id);
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.55 }}
      role="img"
      aria-label={`${a.label} avatar`}
    >
      {a.glyph}
    </span>
  );
}
