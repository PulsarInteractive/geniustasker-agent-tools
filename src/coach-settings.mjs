import * as z from 'zod/v4';
import { fail } from './errors.mjs';

const id = z.string().min(1).max(128);
const revision = z.string().regex(/^[1-9][0-9]{0,31}$/);
const tones = ['gentle', 'direct', 'firm'];
const portraits = ['defaut', 'sobre', 'nature'];
const settings = z.object({
  epoch: id,
  preferences: z
    .object({
      id,
      revision,
      enabled: z.boolean(),
      tone: z.enum([...tones, 'extreme']),
      toneRevision: z.number().int().min(0).max(2147483647),
      showPositiveMoments: z.boolean(),
    })
    .optional(),
  portrait: z.object({ revision, portrait: z.enum(portraits) }).optional(),
});

/** Project grants and IDs never choose whose personal Coach settings to read. */
export async function readCoachSettings(client) {
  const parsed = settings.safeParse(await client.get('coach/settings'));
  if (!parsed.success) {
    fail('invalid_response', 'The personal Coach settings could not be verified.');
  }
  return parsed.data;
}

export const coachChangeSchema = z
  .object({
    operationId: z.guid(),
    issuedAt: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    epoch: id,
    expectedRevision: revision.describe('Current revision of the selected preference or portrait.'),
    id: id
      .optional()
      .describe('Use preferences.id for tone or positive moments. Omit for portrait.'),
    expectedToneRevision: z.number().int().min(0).max(2147483646).optional(),
    setting: z.enum(['tone', 'showPositiveMoments', 'portrait']),
    value: z.union([z.boolean(), z.enum([...tones, ...portraits])]),
  })
  .strict();

/** One existing personal setting per operation. The app owns enrollment and
 * confirmation of Extreme, even when a read shows that tone already in use. */
export function validateCoachChange(input) {
  const parsed = coachChangeSchema.safeParse(input);
  if (parsed.success) {
    const { setting, value, id, expectedToneRevision } = parsed.data;
    if (
      (setting === 'tone' && id && tones.includes(value) && expectedToneRevision !== undefined) ||
      (setting === 'showPositiveMoments' &&
        id &&
        typeof value === 'boolean' &&
        expectedToneRevision === undefined) ||
      (setting === 'portrait' &&
        !id &&
        portraits.includes(value) &&
        expectedToneRevision === undefined)
    ) {
      return parsed.data;
    }
  }
  fail(
    'invalid_arguments',
    'Choose one existing personal Coach setting and its current revision.',
    {
      execution: 'not_started',
      remediation:
        'Read Coach settings first. Tone requires preferences.id and expectedToneRevision. Positive moments take a boolean and preferences.id. Portrait uses its own revision without an id. Confirm Extreme in the app.',
    },
  );
}

const receipt = z.object({ operationId: z.guid(), revision }).strict();
export function validCoachReceipt(value, input) {
  return receipt.safeParse(value).success && value.operationId === input.operationId;
}
