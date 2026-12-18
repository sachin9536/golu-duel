import { describe, expect, it } from 'vitest';
import { ARENA_IDS } from '@golu/combat-engine';
import { ARENA_DISPLAY } from '@golu/shared';
import {
  ARENA_THEMES,
  arenaIntroCard,
  driftPosition,
  lightningAlpha,
  themeFor,
} from '../src/game/arenaThemes';

describe('arena themes', () => {
  it('has a theme for every arena id, keyed by its own id', () => {
    for (const id of ARENA_IDS) expect(ARENA_THEMES[id].id).toBe(id);
  });

  it('gives each arena a distinct sky palette', () => {
    const skies = ARENA_IDS.map((id) => ARENA_THEMES[id].sky.join('-'));
    expect(new Set(skies).size).toBe(ARENA_IDS.length);
  });

  it('maps the arenas to their promised props and particles', () => {
    expect(themeFor('volcanic_crater').ambient).toBe('embers');
    expect(themeFor('frozen_tundra').ambient).toBe('snow');
    expect(themeFor('frozen_tundra').props).toContain('ice_crystals');
    expect(themeFor('haunted_forest').props).toContain('dead_trees');
    expect(themeFor('haunted_forest').ambient).toBe('wisps');
    expect(themeFor('storm_temple').ambient).toBe('rain');
    expect(themeFor('storm_temple').lightning).toBe(true);
    expect(themeFor('storm_temple').props).toContain('pillars');
    expect(themeFor('royal_palace').props).toEqual(expect.arrayContaining(['banners', 'pillars']));
    expect(themeFor('royal_palace').ambient).toBe('gold_dust');
    expect(themeFor('sunken_shrine').ambient).toBe('bubbles');
    expect(themeFor('moonlit_plains').props).toContain('moon');
  });

  it('falls back to the neutral moonlit scene for a missing arena (pre-2.0.0 match)', () => {
    expect(themeFor(null).id).toBe('moonlit_plains');
    expect(themeFor(undefined).id).toBe('moonlit_plains');
  });

  it('builds the intro card from the shared display catalogue', () => {
    const card = arenaIntroCard('volcanic_crater');
    expect(card.title).toBe('VOLCANIC CRATER');
    expect(card.subtitle).toBe(ARENA_DISPLAY.volcanic_crater.modifiers.join('  •  '));
    expect(arenaIntroCard(null).title).toBe('MOONLIT PLAINS');
  });

  it('drifts particles deterministically and keeps them inside the arena box', () => {
    const spec = { u: 0.4, v: 0.6, speed: 1, phase: 1 };
    for (const kind of ['embers', 'snow', 'rain', 'bubbles', 'gold_dust', 'wisps'] as const) {
      const a = driftPosition(kind, spec, 3.3);
      expect(driftPosition(kind, spec, 3.3)).toEqual(a);
      expect(a.y).toBeGreaterThan(-40);
      expect(a.y).toBeLessThan(500);
    }
    expect(driftPosition('snow', spec, 2).y).toBeGreaterThan(driftPosition('snow', spec, 1).y);
    expect(driftPosition('embers', spec, 2).y).toBeLessThan(driftPosition('embers', spec, 1).y);
  });

  it('flashes lightning only in short windows', () => {
    expect(lightningAlpha(1)).toBe(0);
    expect(lightningAlpha(6.15)).toBeGreaterThan(0.5);
  });
});
