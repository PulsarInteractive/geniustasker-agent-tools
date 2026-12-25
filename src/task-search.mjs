import * as z from 'zod/v4';
import { fail } from './errors.mjs';

const scope = z.string().regex(/^project:[a-zA-Z0-9_-]{1,128}$/);
const status = z.enum(['New', 'InProgress', 'Paused', 'Done']);
const cursor = z.string().min(1).max(512);

/** Search is a single page of active task headers in one project. */
export const taskSearchSchema = z
  .object({
    scope,
    q: z
      .string()
      .min(1)
      .max(128)
      .optional()
      .describe(
        'Title text, #42, a project key such as QA-42, or id: followed by a task ID. Digits alone can select a ticket number. Try a distinctive title word when punctuation differs.',
      ),
    status: status.optional().describe('An exact status, alone or combined with q.'),
    after: cursor
      .optional()
      .describe('Use the returned next value with the same scope, q and status.'),
  })
  .strict();

const page = z.object({
  scope,
  type: z.literal('task'),
  archive: z.literal(false),
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(128),
        title: z.string(),
        taskId: z.null(),
        taskNumber: z.number().int().positive().max(2147483647).nullable(),
        state: status.nullable(),
      }),
    )
    .max(25),
  next: cursor.nullable(),
});

/** Preserve the caller's filters and opaque cursor. Never broaden or resume a
 * search automatically when a project changes or access is revoked. */
export async function searchTasks(client, input) {
  const parsed = taskSearchSchema.safeParse(input);
  const q = parsed.data?.q;
  const term = q?.trim();
  const exact = term?.startsWith('id:') ? term.slice(3).trim() : undefined;
  if (
    !parsed.success ||
    (q === undefined && parsed.data.status === undefined) ||
    // eslint-disable-next-line no-control-regex -- Match the project's single-line search input.
    (q !== undefined && (!term || /[\u0000-\u001f\u007f]/u.test(q))) ||
    (exact !== undefined && !/^[a-zA-Z0-9_-]{1,128}$/.test(exact))
  ) {
    fail(
      'invalid_arguments',
      'Choose project:ID and supply a search term (q or --query), a status, or both.',
      { remediation: 'Use title text, #42, QA-42 or id:TASK_ID and a supported task status.' },
    );
  }
  const query = parsed.data;
  let response;
  try {
    response = await client.get('tasks/search', query);
  } catch (error) {
    if (error?.code === 'project_search_reset_required') {
      fail(error.code, 'The project or search context changed.', {
        ...error.details,
        status: error.status,
        remediation:
          'Discard earlier results and restart with the same filters and no after cursor.',
      });
    }
    throw error;
  }
  const result = page.safeParse(response);
  if (
    !result.success ||
    result.data.scope !== query.scope ||
    result.data.next === query.after ||
    result.data.items.some(
      (item) =>
        (query.status !== undefined && item.state !== query.status) ||
        (exact !== undefined && item.id !== exact),
    )
  ) {
    fail(
      'invalid_response',
      'The task search page did not match the requested project or filters.',
    );
  }
  return result.data;
}
