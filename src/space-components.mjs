import * as z from 'zod/v4';
import catalog from '../remote/tool-catalog.json' with { type: 'json' };
import { fail } from './errors.mjs';

const commands = {
  'guides components': 'tasker_guide_components',
};
export const spaceCommands = new Map(
  Object.entries(commands).map(([command, name]) => {
    const tool = catalog.find((item) => item.name === name);
    return [command, { tool, schema: z.fromJSONSchema(tool.inputSchema) }];
  }),
);
const invalid = () =>
  fail('invalid_response', 'The response did not match the selected records.', { status: 502 });
const scopePattern = /^memory:[a-zA-Z0-9_-]{1,128}$/;
const baseId = /^[a-zA-Z0-9_-]{1,128}$/;
const blockId = /^[a-zA-Z0-9_-]{1,80}$/;
const revision = /^[0-9]{1,16}$/;
const unique = (ids) => new Set(ids).size === ids.length;
const linked = z.discriminatedUnion('status', [
  z.object({ blockId: z.string().regex(blockId), status: z.literal('unavailable') }).strict(),
  z
    .object({
      blockId: z.string().regex(blockId),
      status: z.literal('available'),
      kind: z.enum(['guide', 'task']),
      scope: z.string().regex(/^(?:project|memory):[a-zA-Z0-9_-]{1,128}$/),
      targetId: z.string().regex(baseId),
      presentation: z.enum(['link', 'card', 'status', 'checklist', 'table']),
      tableColumns: z
        .array(z.enum(['status', 'revision']))
        .max(2)
        .nullish(),
      tableOrder: z.enum(['Rank', 'Priority', 'DueDate', 'Newest']).nullish(),
      rows: z
        .array(
          z
            .object({
              id: z.string().regex(baseId),
              title: z.string().max(160),
              revision: z.string().regex(revision),
              taskStatus: z.string().max(60),
            })
            .strict(),
        )
        .max(4)
        .nullish(),
      nextRowCursor: z.string().min(1).max(8192).nullish(),
      hasMoreRows: z.boolean().nullish(),
      title: z.string(),
      targetStamp: z.string().nullish(),
      revision: z.string().regex(revision),
      taskStatus: z.string().nullish(),
      checklistCount: z.number().int().nonnegative().nullish(),
      checklistDoneCount: z.number().int().nonnegative().nullish(),
      headerAssetId: z.string().nullish(),
      headerAlt: z.string().nullish(),
    })
    .strict(),
]);

const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);
function validPresentation(input, item) {
  const absent = (...fields) => fields.every((field) => field === undefined || field === null);
  const task = item.kind === 'task';
  if (!item.scope.startsWith(task ? 'project:' : 'memory:')) {
    return false;
  }
  if ((task || item.presentation !== 'card') && !absent(item.headerAssetId, item.headerAlt)) {
    return false;
  }
  if (!task && !absent(item.taskStatus, item.checklistCount, item.checklistDoneCount)) {
    return false;
  }
  if (item.presentation !== 'table') {
    return (
      !input.rowCursor &&
      (task || ['link', 'card'].includes(item.presentation)) &&
      absent(item.rows, item.hasMoreRows, item.nextRowCursor, item.tableColumns, item.tableOrder)
    );
  }
  if (
    !task ||
    !Array.isArray(item.rows) ||
    typeof item.hasMoreRows !== 'boolean' ||
    !unique(item.tableColumns ?? []) ||
    !unique(item.rows.map((row) => row.id))
  ) {
    return false;
  }
  // Cursors belong to a single selected occurrence. Multi-card responses
  // report whether more rows exist but must never forward a cursor.
  const cursorRequired = item.hasMoreRows && input.blockIds.length === 1;
  return cursorRequired
    ? !!item.nextRowCursor && item.nextRowCursor !== input.rowCursor
    : absent(item.nextRowCursor);
}

function validateGuide(input, result) {
  if (
    result?.scope !== input.scope ||
    result.pageId !== input.pageId ||
    !matches(revision, result.revision) ||
    (result.sourceStamp !== undefined &&
      result.sourceStamp !== null &&
      typeof result.sourceStamp !== 'string') ||
    !Array.isArray(result.items) ||
    result.items.length !== input.blockIds.length ||
    Buffer.byteLength(JSON.stringify(result)) > 32768
  ) {
    invalid();
  }
  const selected = new Set(input.blockIds);
  if (
    !result.items.every(
      (item) =>
        linked.safeParse(item).success &&
        selected.delete(item.blockId) &&
        (item.status !== 'available' || validPresentation(input, item)),
    )
  ) {
    invalid();
  }
  return {
    scope: input.scope,
    pageId: input.pageId,
    revision: result.revision,
    ...(result.sourceStamp === undefined ? {} : { sourceStamp: result.sourceStamp }),
    items: result.items,
  };
}

export async function spaceRequest(client, command, value) {
  const entry = spaceCommands.get(command);
  if (!entry) {
    fail('invalid_arguments', 'Choose a supported documentation command.');
  }
  const parsed = entry.schema.safeParse(value);
  if (!parsed.success || !scopePattern.test(parsed.data.scope)) {
    fail('invalid_arguments', entry.tool.description);
  }
  const input = parsed.data;
  if (
    !unique(input.blockIds) ||
    !input.blockIds.every((id) => matches(blockId, id)) ||
    (typeof input.rowCursor === 'string' && (!input.rowCursor || input.blockIds.length !== 1))
  ) {
    fail(
      'invalid_arguments',
      'Select each component block once, using its ID from the page outline.',
    );
  }
  const result = await client.transport.request('/api/agents/v1/' + entry.tool.route, {
    method: 'POST',
    json: input,
    token: await client.accessToken(),
  });
  return validateGuide(input, result);
}
