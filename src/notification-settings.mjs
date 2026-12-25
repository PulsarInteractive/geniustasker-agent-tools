import * as z from 'zod/v4';
import { fail } from './errors.mjs';

const purpose = z.enum([
  'deadlines',
  'conversations',
  'invitations',
  'projects',
  'feedback',
  'coach',
  'goals',
  'levels',
  'tasks',
  'mentions',
  'project_questions',
  'ticket_comments',
  'ticket_updates',
  'agent_activity',
]);
const generation = z.union([
  z.literal('none'),
  z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
]);
export const notificationChangeSchema = z
  .object({
    purpose,
    enabled: z.boolean(),
    expectedGeneration: generation.describe(
      'The generation read for this category, including none for an unset choice.',
    ),
  })
  .strict();
const id = z.string().min(1).max(128);
const revision = z.string().regex(/^[1-9][0-9]{0,31}$/);
const threshold = z.enum(['None', 'Minor', 'Normal', 'Important', 'Critical']);
const progress = z
  .object({
    accountEnabled: z.boolean(),
    goals: z.boolean(),
    levels: z.boolean(),
    taskThreshold: threshold,
    epoch: id.optional(),
    revision: revision.optional(),
  })
  .refine((value) => (value.epoch === undefined) === (value.revision === undefined));
const filter = {
  setting: z.enum(['goals', 'levels', 'taskThreshold']),
  value: z.union([z.boolean(), threshold]),
};
export const notificationFilterSchema = z
  .object({
    epoch: id,
    expectedRevision: revision,
    ...filter,
  })
  .strict();
const receipt = z.object({ revision, ...filter }).strict();

const settings = z.object({
  progress,
  choices: z
    .array(z.object({ purpose, enabled: z.boolean().nullable(), generation }))
    .length(purpose.options.length),
});

/** Both MCP adapters verify the selected category before reporting a change.
 * The server rotates its generation even when the value was already set. */
export function validateNotificationSettings(value, change) {
  const parsed = settings.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.choices.some(
      (choice, index) =>
        choice.purpose !== purpose.options[index] ||
        (choice.enabled === null) !== (choice.generation === 'none') ||
        (choice.purpose === change?.purpose &&
          (choice.enabled !== change.enabled || choice.generation === change.expectedGeneration)),
    )
  ) {
    if (change) {
      fail(
        'notification_settings_unavailable',
        'The notification settings could not be verified. Do not repeat the change. Check the current choices in the app and contact support if needed.',
        { status: 503, execution: 'unknown', remediation: 'contact_support' },
      );
    }
    fail('invalid_response', 'The personal notification choices could not be verified.', {
      execution: 'not_applicable',
      remediation: 'Reread notification settings before deciding whether a change is needed.',
    });
  }
  return parsed.data;
}

/** Unset personal choices are returned as null, independent of OS delivery. */
export async function readNotificationSettings(client) {
  return validateNotificationSettings(await client.get('notification/settings'));
}

/** A generation belongs to exactly one category. After uncertainty, read back
 * the current choice before deciding whether another change is necessary. */
export async function updateNotification(client, input) {
  const parsed = notificationChangeSchema.safeParse(input);
  if (!parsed.success) {
    fail(
      'invalid_arguments',
      'Choose one notification category, a boolean and its current generation.',
    );
  }
  const reply = await postChoice(client, 'settings', parsed.data);
  return validateNotificationSettings(reply, parsed.data);
}

export async function updateProgressFilter(client, input) {
  const parsed = notificationFilterSchema.safeParse(input);
  if (
    !parsed.success ||
    (parsed.data.setting === 'taskThreshold') !== (typeof parsed.data.value === 'string')
  ) {
    fail(
      'invalid_arguments',
      'Use a boolean for goals or levels, or a priority threshold for taskThreshold. Read the progress revision first.',
    );
  }
  const saved = receipt.safeParse(await postChoice(client, 'filter', parsed.data));
  if (
    !saved.success ||
    saved.data.setting !== parsed.data.setting ||
    saved.data.value !== parsed.data.value ||
    saved.data.revision === parsed.data.expectedRevision
  ) {
    fail('invalid_response', 'The saved progress filter could not be verified.', {
      execution: 'unknown',
      remediation: 'Reread notification settings before deciding whether a change is needed.',
    });
  }
  return saved.data;
}

async function postChoice(client, route, input) {
  const token = await client.accessToken();
  try {
    return await client.transport.request(`/api/agents/v1/notification/${route}`, {
      method: 'POST',
      token,
      json: input,
    });
  } catch (error) {
    // The preference may have committed before the progress read failed.
    // Preserve the service's no-repeat guidance and support request ID.
    if (error?.code === 'notification_settings_unavailable') {
      throw error;
    }
    if (
      error?.status === 409 ||
      (error?.details?.execution === 'unknown' && ![401, 403, 429].includes(error.status))
    ) {
      fail(error.code, error.message, {
        ...error.details,
        status: error.status,
        remediation:
          route === 'filter'
            ? 'Reread the progress filter before retrying. Confirm any newer choice before replacing it.'
            : 'Reread this category before changing it again. Keep the current generation if the requested choice is still needed.',
      });
    }
    throw error;
  }
}
