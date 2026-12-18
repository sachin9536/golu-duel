import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DialogueBubbles } from '../src/ui/battle/DialogueBubbles';
import type { Bubble } from '../src/state/reducer';

describe('DialogueBubbles', () => {
  it('renders HTML-like taunt text as literal text, never as markup', () => {
    const evil = '<img src=x onerror="alert(1)"><b>bold</b> & <script>x()</script>';
    const bubbles: Bubble[] = [{ id: 1, key: 'k', slot: 2, text: evil, kind: 'taunt', round: 1 }];
    const { container } = render(
      <DialogueBubbles bubbles={bubbles} mySlot={1} onExpire={() => undefined} />,
    );
    const bubble = screen.getByTestId('dialogue-bubble');
    expect(bubble.textContent).toBe(evil);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('puts the viewer on the left and the opponent on the right', () => {
    const bubbles: Bubble[] = [
      { id: 1, key: 'a', slot: 1, text: 'mine', kind: 'dialogue', round: 1 },
      { id: 2, key: 'b', slot: 2, text: 'theirs', kind: 'dialogue', round: 1 },
    ];
    const { container } = render(
      <DialogueBubbles bubbles={bubbles} mySlot={1} onExpire={() => undefined} />,
    );
    expect(container.querySelector('.bubbles__col--left')?.textContent).toBe('mine');
    expect(container.querySelector('.bubbles__col--right')?.textContent).toBe('theirs');
  });
});
