import type { CSSProperties } from 'react';

type CountStyle = CSSProperties & { '--num': number };

/**
 * A number that counts up visually (CSS counter animation) while the real text node always holds
 * the final value, so screen readers, tests and reduced-motion users see the truth immediately.
 */
export function CountUp({ value, testId }: { value: number; testId?: string }) {
  const style: CountStyle = { '--num': value };
  return (
    <strong className="countup" style={style} data-testid={testId}>
      {value}
    </strong>
  );
}
