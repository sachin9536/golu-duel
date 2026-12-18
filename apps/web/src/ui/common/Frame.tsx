import type { ReactNode } from 'react';
import { cx } from './cx';

export type FrameTone = 'arcane' | 'parchment' | 'gold';

/** Ribbon title banner. Renders an <h2> so the page outline stays meaningful. */
export function Ribbon({
  children,
  tone = 'gold',
  className,
}: {
  children: ReactNode;
  tone?: 'gold' | 'violet' | 'ruby' | 'emerald';
  className?: string;
}) {
  return (
    <h2 className={cx('ribbon', `ribbon--${tone}`, className)}>
      <span className="ribbon__text">{children}</span>
    </h2>
  );
}

/** Ornate plaque: double border, gem corners, rune texture, optional ribbon title. */
export function Frame({
  title,
  tone = 'arcane',
  className,
  children,
  label,
  testId,
}: {
  title?: ReactNode;
  tone?: FrameTone;
  className?: string;
  children: ReactNode;
  label?: string;
  testId?: string;
}) {
  return (
    <section
      className={cx('frame', `frame--${tone}`, title !== undefined && 'frame--titled', className)}
      aria-label={label}
      data-testid={testId}
    >
      <i className="frame__gem frame__gem--tl" aria-hidden="true" />
      <i className="frame__gem frame__gem--tr" aria-hidden="true" />
      <i className="frame__gem frame__gem--bl" aria-hidden="true" />
      <i className="frame__gem frame__gem--br" aria-hidden="true" />
      {title !== undefined && <Ribbon>{title}</Ribbon>}
      <div className="frame__body">{children}</div>
    </section>
  );
}
