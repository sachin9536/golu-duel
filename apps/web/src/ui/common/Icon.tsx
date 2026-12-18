export type IconName =
  | 'scroll'
  | 'trophy'
  | 'gear'
  | 'door'
  | 'back'
  | 'crown'
  | 'flame'
  | 'swords'
  | 'check'
  | 'hourglass';

const PATHS: Record<IconName, string> = {
  scroll:
    'M7 4h11a3 3 0 0 1 3 3v1h-3v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-1h12v1a1 1 0 0 0 2 0V7a1 1 0 0 0-1-1H7zM9 9h6v2H9zm0 4h6v2H9z',
  trophy:
    'M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v3H8v-3h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3zM6 7v1a2 2 0 0 0 1 1.7V7zm12 0h-1v2.7A2 2 0 0 0 18 8z',
  gear: 'M10.5 2h3l.5 2.6 1.9.8 2.2-1.5 2.1 2.1-1.5 2.2.8 1.9L22 10.5v3l-2.6.5-.8 1.9 1.5 2.2-2.1 2.1-2.2-1.5-1.9.8L13.5 22h-3l-.5-2.6-1.9-.8-2.2 1.5-2.1-2.1 1.5-2.2-.8-1.9L2 13.5v-3l2.6-.5.8-1.9-1.5-2.2 2.1-2.1 2.2 1.5 1.9-.8zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  door: 'M5 3h10a2 2 0 0 1 2 2v3h-2V5H7v14h8v-3h2v3a2 2 0 0 1-2 2H5zm12 6 4 3-4 3v-2h-6v-2h6z',
  back: 'M14 5l-7 7 7 7 2-2-5-5 5-5z',
  crown: 'M3 8l4.5 3L12 4l4.5 7L21 8l-2 11H5z',
  flame: 'M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-10z',
  swords: 'M4 3l6 6-1 2-2 .5L3 7zm16 0v4l-4 4.5-2-.5-1-2zm-9 9l2 2-7 7-2-2zm2 0l7 7-2 2-7-7z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  hourglass: 'M6 2h12v5l-4 5 4 5v5H6v-5l4-5-4-5z',
};

/** Tiny code-drawn glyph set (24x24, fill = currentColor). */
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} fill="currentColor" />
    </svg>
  );
}
