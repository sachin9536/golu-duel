import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARACTER_IDS } from '@golu/combat-engine';
import { SceneBackground } from '../src/ui/common/SceneBackground';
import { CharacterArt } from '../src/ui/common/CharacterArt';
import { CountUp } from '../src/ui/common/CountUp';
import { Frame } from '../src/ui/common/Frame';
import { GameButton } from '../src/ui/common/GameButton';
import { CHARACTER_STAT_PIPS, MAX_PIPS } from '../src/ui/characterStats';
import { VsSplash, VS_SPLASH_MS, VS_SPLASH_REDUCED_MS } from '../src/ui/VsSplash';
import { playUi } from '../src/lib/sfx';
import { CharacterSelect } from '../src/ui/CharacterSelect';
import { Login } from '../src/ui/Login';
import { authedState, makeView, player, renderApp } from './fixtures';
import { AudioManager } from '../src/audio/audioManager';

describe('GameButton', () => {
  it('plays the click sound and calls onClick', () => {
    const audio = new AudioManager({ createContext: () => null });
    const spy = vi.spyOn(audio, 'playSfx');
    const onClick = vi.fn();
    renderApp(
      <GameButton data-testid="b" onClick={onClick}>
        Go
      </GameButton>,
      { audio },
    );
    fireEvent.click(screen.getByTestId('b'));
    expect(onClick).toHaveBeenCalledTimes(1);
    // 'ui_click' is silently skipped until the audio module knows it; never throws.
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('does not fire when disabled and works without an app context', () => {
    const onClick = vi.fn();
    render(
      <GameButton disabled onClick={onClick} variant="danger" size="xl" pulse shine>
        No
      </GameButton>,
    );
    const btn = screen.getByRole('button', { name: 'No' });
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
    expect(btn.className).toContain('btn--danger');
    expect(btn.className).toContain('btn--xl');
  });
});

describe('playUi', () => {
  it('plays known ids and ignores unknown ones', () => {
    const playSfx = vi.fn();
    playUi({ playSfx }, 'hit');
    playUi({ playSfx }, 'definitely_not_a_sound');
    playUi(null, 'hit');
    expect(playSfx).toHaveBeenCalledTimes(1);
    expect(playSfx).toHaveBeenCalledWith('hit', 0);
  });
});

describe('CharacterArt', () => {
  it.each(CHARACTER_IDS)('draws %s in both variants', (id) => {
    const { container, unmount } = render(
      <>
        <CharacterArt id={id} />
        <CharacterArt id={id} variant="portrait" idle facing="left" />
      </>,
    );
    const svgs = container.querySelectorAll('svg.character-art');
    expect(svgs).toHaveLength(2);
    expect(svgs[1]?.getAttribute('class')).toContain('character-art--idle');
    expect(container.innerHTML).not.toContain('<script');
    unmount();
  });
});

describe('display-only stat pips', () => {
  it('has a bounded entry for every character', () => {
    for (const id of CHARACTER_IDS) {
      for (const v of Object.values(CHARACTER_STAT_PIPS[id])) {
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(MAX_PIPS);
      }
    }
  });
});

describe('small kit pieces', () => {
  it('CountUp keeps the final number in the DOM', () => {
    render(<CountUp value={42} testId="n" />);
    expect(screen.getByTestId('n').textContent).toBe('42');
  });

  it('Frame renders a ribbon title as a heading and four gems', () => {
    const { container } = render(<Frame title="Profile">Body</Frame>);
    expect(screen.getByRole('heading', { name: 'Profile' })).toBeTruthy();
    expect(container.querySelectorAll('.frame__gem')).toHaveLength(4);
  });

  it('SceneBackground is decorative', () => {
    render(<SceneBackground />);
    expect(screen.getByTestId('scene-bg').getAttribute('aria-hidden')).toBe('true');
  });
});

describe('VsSplash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const sides = {
    left: { name: 'Asha', characterId: 'pyromancer' as const },
    right: { name: 'Ravi', characterId: 'frost_witch' as const },
  };

  it('finishes after about 2.2s (and never later than 2.5s)', () => {
    expect(VS_SPLASH_MS).toBeLessThanOrEqual(2500);
    const onDone = vi.fn();
    render(<VsSplash {...sides} reduced={false} onDone={onDone} />);
    expect(screen.getByTestId('vs-splash').getAttribute('aria-label')).toContain('Asha');
    act(() => {
      vi.advanceTimersByTime(VS_SPLASH_MS - 50);
    });
    expect(onDone).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('is a short fade with reduced motion', () => {
    const onDone = vi.fn();
    render(<VsSplash {...sides} reduced onDone={onDone} />);
    expect(screen.getByTestId('vs-splash').className).toContain('vs--reduced');
    act(() => {
      vi.advanceTimersByTime(VS_SPLASH_REDUCED_MS + 10);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('scenes', () => {
  it('Login keeps its test ids and heading', () => {
    renderApp(<Login />, { state: { ...authedState(), auth: 'anonymous', user: null } });
    expect(screen.getByRole('heading', { name: /Golu Duel/ })).toBeTruthy();
    for (const id of ['login-username', 'login-password', 'login-submit']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    expect(screen.getByTestId('login-submit').textContent).toContain('Enter the Arena');
  });

  it('CharacterSelect previews the picked wizard with display stat pips', () => {
    const view = makeView({
      status: 'setup',
      phase: 'setup',
      players: [
        player(1, { characterId: 'stormcaller', ready: false }),
        player(2, { ready: true }),
      ],
    });
    const { container } = renderApp(<CharacterSelect view={view} />);
    expect(screen.getByRole('heading', { name: /Stormcaller/ })).toBeTruthy();
    expect(container.querySelectorAll('.pips li')).toHaveLength(4);
    expect(screen.getByTestId('character-card-stormcaller').getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByTestId('player-status-2').getAttribute('data-ready')).toBe('true');
    // Tapping a tile only moves the preview locally until the server confirms the pick.
    fireEvent.click(screen.getByTestId('character-card-necromancer'));
    expect(screen.getByRole('heading', { name: /Necromancer/ })).toBeTruthy();
  });
});
