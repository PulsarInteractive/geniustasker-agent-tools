import * as z from 'zod/v4';
import { fail } from './errors.mjs';
import { isDocumentationPage } from './documentation-selectors.mjs';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const scope = z.string().regex(/^memory:[a-zA-Z0-9_-]{1,128}$/);
const cursor = {
  epoch: z.string().min(1).max(128).optional(),
  checkpoint: z
    .string()
    .regex(/^(0|[1-9][0-9]*)$/)
    .max(32)
    .optional(),
};
export const searchSchema = z
  .object({
    scope,
    query: z.string().trim().min(1).max(200),
    collection: z.literal('pages').optional(),
    after: id.optional(),
    ...cursor,
  })
  .strict()
  .refine((value) => !value.after || !!(value.epoch && value.checkpoint), {
    message: 'Continuation needs epoch and checkpoint.',
  });
export const referenceSchema = z
  .object({
    scope,
    pageId: id,
    blockId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,80}$/)
      .optional(),
  })
  .strict();

function input(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    fail(
      'invalid_arguments',
      'Use a memory scope and the documented search or reference parameters.',
    );
  }
  return parsed.data;
}

export function validatePageSelection(page) {
  if (!isDocumentationPage(page)) {
    fail(
      'invalid_arguments',
      'Choose a documentation page, a page link or a project task component.',
    );
  }
}

/** Query one bounded page without following cursors or retrying automatically. */
export async function searchMemory(client, value) {
  const query = input(searchSchema, value);
  const result = await client.get('knowledge', { ...query, mode: 'search' });
  if (
    result?.scope !== query.scope ||
    result.mode !== 'search' ||
    !Array.isArray(result.items) ||
    result.items.length > 25
  ) {
    fail('invalid_response', 'The search response does not match the requested scope.');
  }
  return result;
}

/** Resolve a link with the current permissions. Keep the referring text intact. */
export async function resolveMemory(client, value) {
  const query = input(referenceSchema, value);
  const result = await client.get('reference', query);
  if (
    result?.scope !== query.scope ||
    result.pageId !== query.pageId ||
    result.blockId !== (query.blockId ?? null) ||
    !['available', 'unavailable', 'missing'].includes(result.status) ||
    (result.status === 'available' ? result.page?.id !== query.pageId : result.page !== null) ||
    (result.status === 'unavailable' && (result.epoch !== null || result.accessRevision !== null))
  ) {
    fail(
      'invalid_response',
      'The reference response does not match the requested target or current access.',
    );
  }
  return result;
}
