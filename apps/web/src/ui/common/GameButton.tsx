import { useContext, type ButtonHTMLAttributes, type MouseEvent } from 'react';
import { AppContext } from '../../app/context';
import { playUi } from '../../lib/sfx';
import { cx } from './cx';

export type GameButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
export type GameButtonSize = 'md' | 'lg' | 'xl';

export interface GameButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GameButtonVariant;
  size?: GameButtonSize;
  block?: boolean;
  /** Diagonal shine sweep across the button. */
  shine?: boolean;
  /** Pulsing glow, for the one call to action on a screen. */
  pulse?: boolean;
  /** Sound to play on click (defaults to the UI click). */
  sfx?: string;
}

/** Chunky 3D game button: gloss, lip, press-down, bounce and a click sound. */
export function GameButton({
  variant = 'primary',
  size = 'md',
  block = false,
  shine = false,
  pulse = false,
  sfx = 'ui_click',
  className,
  type = 'button',
  onClick,
  children,
  ...rest
}: GameButtonProps) {
  const audio = useContext(AppContext)?.audio ?? null;
  const handle = (e: MouseEvent<HTMLButtonElement>): void => {
    if (!e.currentTarget.disabled) playUi(audio, sfx);
    onClick?.(e);
  };
  return (
    <button
      {...rest}
      type={type}
      className={cx(
        'btn',
        `btn--${variant}`,
        size !== 'md' && `btn--${size}`,
        block && 'btn--block',
        shine && 'btn--shine',
        pulse && 'btn--pulse',
        className,
      )}
      onClick={handle}
    >
      <span className="btn__label">{children}</span>
    </button>
  );
}
