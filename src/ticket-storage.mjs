import * as z from 'zod/v4';
import catalog from '../remote/tool-catalog.json' with { type: 'json' };
import { fail } from './errors.mjs';
import { randomUUID } from 'node:crypto';
import { attachmentPreview, attachmentReceipt } from './attachment-receipt.mjs';

export const ticketStorageTools = new Map(
  catalog
    .filter(
      (tool) =>
        /^tasker_(storage|attachment)_/.test(tool.name) && tool.route?.startsWith('storage/'),
    )
    .map((tool) => [
      tool.name.slice('tasker_'.length).replace('_', ' '),
      { tool, schema: z.fromJSONSchema(tool.inputSchema) },
    ]),
);

export async function ticketStorageRequest(client, command, input) {
  const entry = ticketStorageTools.get(command);
  const parsed = entry?.schema.safeParse(input);
  if (!parsed?.success) {
    fail(
      'invalid_arguments',
      'Supply one project and the exact fields for this storage operation.',
    );
  }
  const { tool } = entry,
    data = parsed.data;
  if (!/^project:[A-Za-z0-9_-]{1,128}$/.test(data.scope)) {
    fail('invalid_arguments', 'A selected project scope is required.');
  }
  if (
    command === 'storage selection' &&
    ((data.taskIds === undefined) === (data.attachmentIds === undefined) ||
      (data.taskIds ?? data.attachmentIds).length !== 1)
  ) {
    fail('invalid_arguments', 'Estimate exactly one task or attachment.');
  }
  if (command === 'attachment preview' && data.action !== 'add' && !data.attachmentId) {
    fail(
      'invalid_arguments',
      'Use the selected attachmentId for a replacement or removal. With storage:read, find it in tasker_storage_files.',
    );
  }
  const preview = command === 'attachment preview';
  if (preview && data.attachmentId === undefined) {
    data.attachmentId = randomUUID();
  }
  const result =
    tool.method === 'POST'
      ? await client.transport.request('/api/agents/v1/' + tool.route, {
          method: 'POST',
          json: data,
          token: await client.accessToken(),
        })
      : await client.get(tool.route, data);
  if (preview) {
    const target = attachmentPreview(data, result, () => ({
      operationId: randomUUID(),
      issuedAt: Date.now(),
    }));
    if (!target) {
      fail('invalid_response', 'Check the ticket and preview the file again before uploading.', {
        execution: 'not_started',
      });
    }
    return target;
  }
  if (!tool.write) {
    return result;
  }
  const receipt = attachmentReceipt(data, result);
  if (!receipt) {
    fail('invalid_response', 'The selected ticket attachment could not be verified.', {
      execution: 'unknown',
      retryable: true,
      remediation:
        'Retry the same attachment action with all the original fields. Do not start a new upload or operation.',
    });
  }
  return receipt;
}
