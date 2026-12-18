import { describe, expect, it } from 'vitest';
import {
  ActionSubmitSchema,
  CreateTauntSchema,
  TauntSendSchema,
  UpdateTauntSchema,
  CharacterSelectSchema,
  ProfileSettingsSchema,
} from '@golu/shared';

const matchId = '7f1f0d7c-3a4b-4c1e-9f5e-2b8a1c3d4e5f';

describe('socket payload schemas', () => {
  it('accepts a minimal action submission', () => {
    expect(
      ActionSubmitSchema.safeParse({
        matchId,
        round: 1,
        actionId: 'fireball',
        submissionId: 'abcDEF12',
      }).success,
    ).toBe(true);
  });

  it('accepts an optional prediction category and rejects unknown ones', () => {
    const base = { matchId, round: 1, actionId: 'fireball', submissionId: 'abcDEF12' };
    for (const prediction of ['attack', 'defence', 'utility', 'ultimate', null]) {
      expect(ActionSubmitSchema.safeParse({ ...base, prediction }).success).toBe(true);
    }
    expect(ActionSubmitSchema.safeParse({ ...base, prediction: 'fireball' }).success).toBe(false);
    expect(ActionSubmitSchema.safeParse({ ...base, prediction: 3 }).success).toBe(false);
  });

  it('validates profile settings including masterVolume and catSkin', () => {
    expect(ProfileSettingsSchema.safeParse({ masterVolume: 0.5, catSkin: 'royal' }).success).toBe(
      true,
    );
    expect(ProfileSettingsSchema.safeParse({ masterVolume: 1.5 }).success).toBe(false);
    expect(ProfileSettingsSchema.safeParse({ catSkin: 'golden' }).success).toBe(false);
    expect(ProfileSettingsSchema.safeParse({ extra: 1 }).success).toBe(false);
  });

  it.each([
    [
      'client-supplied damage',
      { matchId, round: 1, actionId: 'fireball', submissionId: 'abcDEF12', damage: 999 },
    ],
    [
      'claimed user id',
      { matchId, round: 1, actionId: 'fireball', submissionId: 'abcDEF12', userId: 'x' },
    ],
    ['unknown action', { matchId, round: 1, actionId: 'nuke', submissionId: 'abcDEF12' }],
    ['bad round', { matchId, round: 0, actionId: 'fireball', submissionId: 'abcDEF12' }],
    ['fractional round', { matchId, round: 1.5, actionId: 'fireball', submissionId: 'abcDEF12' }],
    ['bad match id', { matchId: 'nope', round: 1, actionId: 'fireball', submissionId: 'abcDEF12' }],
    ['bad submission id', { matchId, round: 1, actionId: 'fireball', submissionId: '<script>' }],
  ])('rejects %s', (_name, payload) => {
    expect(ActionSubmitSchema.safeParse(payload).success).toBe(false);
  });

  it('rejects raw text taunts over the socket (only IDs are accepted)', () => {
    expect(
      TauntSendSchema.safeParse({
        matchId,
        round: 1,
        taunt: { kind: 'phrase', phraseId: 'pagal_wagal' },
      }).success,
    ).toBe(true);
    expect(
      TauntSendSchema.safeParse({ matchId, round: 1, taunt: { kind: 'text', text: 'hi' } }).success,
    ).toBe(false);
    expect(
      TauntSendSchema.safeParse({
        matchId,
        round: 1,
        taunt: { kind: 'phrase', phraseId: '<b>x</b>' },
      }).success,
    ).toBe(false);
  });

  it('validates character ids', () => {
    expect(CharacterSelectSchema.safeParse({ matchId, characterId: 'pyromancer' }).success).toBe(
      true,
    );
    expect(CharacterSelectSchema.safeParse({ matchId, characterId: 'god_mode' }).success).toBe(
      false,
    );
  });
});

describe('custom taunt schemas', () => {
  it('trims and accepts normal text, including HTML-like text which is rendered as text', () => {
    const r = CreateTauntSchema.parse({ text: '  <b>hello</b>  ' });
    expect(r.text).toBe('<b>hello</b>');
  });

  it('rejects empty, overlong and control-character text', () => {
    expect(CreateTauntSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(CreateTauntSchema.safeParse({ text: 'x'.repeat(101) }).success).toBe(false);
    expect(CreateTauntSchema.safeParse({ text: 'a\u0000b' }).success).toBe(false);
    expect(CreateTauntSchema.safeParse({ text: 'ok', damage: 50 }).success).toBe(false);
  });

  it('requires something to update', () => {
    expect(UpdateTauntSchema.safeParse({}).success).toBe(false);
    expect(UpdateTauntSchema.safeParse({ enabled: false }).success).toBe(true);
  });
});
