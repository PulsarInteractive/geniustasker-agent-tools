import * as z from 'zod/v4';
import { fail } from './errors.mjs';
import { matchesAttachmentName, projectFileTypes } from './attachment-types.mjs';

export { projectFileTypes };
export function validProjectFileName(name, type) {
  return projectFileTypes.includes(type) && matchesAttachmentName(name, type);
}
const scope = z.string().regex(/^project:[a-zA-Z0-9_-]{1,128}$/);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const cursor = z.string().min(1).max(512);
export const projectFilesSchema = z
  .object({ scope, id: id.optional(), after: cursor.optional() })
  .strict();
const projectTarget = z.object({
  scope,
  ownerId: id,
  epoch: z.string().min(1).max(128),
});
const inventory = projectTarget.extend({
  items: z
    .array(
      z.object({
        id,
        fileName: z.string().min(1).max(200),
        contentType: z.enum(projectFileTypes),
        sizeBytes: z.number().int().positive().max(15_000_000),
      }),
    )
    .max(25),
  next: cursor.nullable(),
});

/** Recheck projectfiles:add using the exact same session as the transfer.
 * The upload grant is independent of permission to list existing files. */
export async function projectUploadOwner(transport, token, input) {
  const result = projectTarget.safeParse(
    await transport.request('/api/agents/v1/project/files/target', {
      token,
      query: { scope: input.scope },
    }),
  );
  if (!result.success || result.data.scope !== input.scope) {
    fail('invalid_response', 'The upload target did not match the selected project.');
  }
  if (result.data.epoch !== input.expectedEpoch) {
    fail('media_context_changed', 'The project has changed since the selected revision.', {
      execution: 'not_started',
      remediation:
        'Read the project again and confirm the intended destination before preparing a new upload.',
    });
  }
  return result.data.ownerId;
}

/** Project files have their own inventory and grants, separate from ticket files. */
export async function readProjectFiles(client, input) {
  const parsed = projectFilesSchema.safeParse(input);
  if (!parsed.success || (parsed.data.id && parsed.data.after)) {
    fail(
      'invalid_arguments',
      'Choose one project. Use either an exact file ID or a list continuation.',
    );
  }
  let response;
  try {
    response = await client.get('project/files', parsed.data);
  } catch (error) {
    if (error?.code === 'project_files_reset_required') {
      fail(error.code, 'The project or file list changed.', {
        ...error.details,
        status: error.status,
        remediation: 'Discard earlier pages and restart the same project file list without after.',
      });
    }
    throw error;
  }
  const result = inventory.safeParse(response);
  if (
    !result.success ||
    result.data.scope !== parsed.data.scope ||
    result.data.next === parsed.data.after ||
    (parsed.data.id &&
      (result.data.next !== null ||
        result.data.items.length > 1 ||
        result.data.items.some((item) => item.id !== parsed.data.id)))
  ) {
    fail('invalid_response', 'The project file list did not match the selected project or file.');
  }
  return result.data;
}
