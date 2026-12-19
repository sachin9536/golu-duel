/** HTTP request schemas shared by the server (validation) and the client (typing). */
import { z } from 'zod';
import { CUSTOM_TAUNT_MAX_LENGTH } from './content/phrases.js';
import { CAT_SKINS } from './content/world.js';

/** Trims and rejects empty / overlong / control-character text. Rendered as text only. */
export const TauntTextSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(
    z
      .string()
      .min(1, 'Taunt cannot be empty')
      .max(CUSTOM_TAUNT_MAX_LENGTH, `Taunt must be at most ${CUSTOM_TAUNT_MAX_LENGTH} characters`)
      // eslint-disable-next-line no-control-regex -- intentionally rejecting control characters
      .refine((s) => !/[\u0000-\u001f\u007f]/.test(s), 'Taunt contains invalid characters'),
  );

export const CreateTauntSchema = z.object({ text: TauntTextSchema }).strict();
export const UpdateTauntSchema = z
  .object({ text: TauntTextSchema.optional(), enabled: z.boolean().optional() })
  .strict()
  .refine((v) => v.text !== undefined || v.enabled !== undefined, 'Nothing to update');

export const HistoryQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    before: z.iso.datetime().optional(),
  })
  .strict();

export type CreateTauntBody = z.infer<typeof CreateTauntSchema>;
export type UpdateTauntBody = z.infer<typeof UpdateTauntSchema>;

/** Profile settings (partial update). Unknown keys are rejected. */
export const ProfileSettingsSchema = z
  .strictObject({
    reducedMotion: z.enum(['system', 'on', 'off']),
    masterMuted: z.boolean(),
    masterVolume: z.number().min(0).max(1),
    musicVolume: z.number().min(0).max(1),
    effectsVolume: z.number().min(0).max(1),
    dialogueVolume: z.number().min(0).max(1),
    catSkin: z.enum(CAT_SKINS),
    /** Phone vibration on big hits (Android only; iPhone Safari has no Vibration API). */
    vibration: z.boolean(),
  })
  .partial();
export type ProfileSettingsPatch = z.infer<typeof ProfileSettingsSchema>;
