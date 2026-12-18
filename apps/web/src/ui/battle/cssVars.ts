import type { CSSProperties } from 'react';

/** Typed way to pass CSS custom properties through `style` without casting. */
export function cssVars(vars: Record<`--${string}`, string | number>): CSSProperties {
  return Object.assign<CSSProperties, Record<string, string | number>>({}, vars);
}
