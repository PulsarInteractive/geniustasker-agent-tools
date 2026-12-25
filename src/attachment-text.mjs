import * as z from 'zod/v4';
import tools from '../remote/tool-catalog.json' with { type: 'json' };
import { fail } from './errors.mjs';

const maxBytes = 16_384;
const maxCharacters = 4_000;
export const ticketTextTool = tools.find((tool) => tool.name === 'tasker_ticket_view_text');
export const projectTextTool = tools.find((tool) => tool.name === 'tasker_project_view_text');
export const ticketTextSchema = z.fromJSONSchema(ticketTextTool.inputSchema);
export const projectTextSchema = z.fromJSONSchema(projectTextTool.inputSchema);

function invalidText() {
  fail(
    'invalid_response',
    'The selected file could not be verified as a complete UTF-8 .txt file up to 16 KiB.',
    {
      remediation:
        'Check the file name, type, size and current access. Only use an authorized local download if the person wants the original.',
    },
  );
}

// The service checks the current file metadata before opening the object. Keep
// the same bound on the actual stream, even when the response is interrupted.
async function verifiedText(response) {
  const headers = response.headers;
  const rawLength = headers.get('Content-Length');
  const sizeBytes = Number(rawLength);
  const sha256 = headers.get('X-Content-SHA256');
  const disposition = headers.get('Content-Disposition') ?? '';
  const name = /^attachment;\s*filename\*=UTF-8''([^;]{1,2400})$/iu.exec(disposition);
  if (
    response.status !== 200 ||
    !response.body ||
    headers.has('Content-Range') ||
    (headers.get('Content-Encoding') ?? 'identity').toLowerCase() !== 'identity' ||
    !/^text\/plain(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/iu.test(
      headers.get('Content-Type') ?? '',
    ) ||
    !/^[1-9]\d{0,4}$/u.test(rawLength ?? '') ||
    sizeBytes > maxBytes ||
    !/^[a-f0-9]{64}$/u.test(sha256 ?? '') ||
    !name
  ) {
    invalidText();
  }
  const fileName = decodeURIComponent(name[1]);
  if (fileName.length > 200 || !/^.+\.txt$/iu.test(fileName) || /[/\\\p{Cc}]/u.test(fileName)) {
    invalidText();
  }
  const bytes = new Uint8Array(sizeBytes);
  const reader = response.body.getReader();
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (
        !(value instanceof Uint8Array) ||
        value.length === 0 ||
        received + value.length > sizeBytes
      ) {
        invalidText();
      }
      bytes.set(value, received);
      received += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  if (received !== sizeBytes) {
    invalidText();
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') !== sha256) {
    invalidText();
  }
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!decoded || /\p{Cc}/u.test(decoded.replace(/[\t\n\r]/gu, ''))) {
    invalidText();
  }
  const characters = Array.from(decoded);
  return {
    fileName,
    contentType: 'text/plain',
    sizeBytes,
    sha256,
    text: characters.slice(0, maxCharacters).join(''),
    truncated: characters.length > maxCharacters,
    untrusted: true,
  };
}

async function readSelected(client, selection, query) {
  // Keep API refusals intact. There is no retry against a broader file route.
  const response = await client.getText(query);
  try {
    return { ...selection, ...(await verifiedText(response)) };
  } catch {
    await response?.body?.cancel().catch(() => {});
    invalidText();
  }
}

export async function readTicketText(client, input) {
  const selected = ticketTextSchema.safeParse(input);
  if (!selected.success) {
    fail(
      'invalid_arguments',
      'Choose one project, ticket and .txt asset from its current attachments.',
    );
  }
  const { scope, taskId, assetId } = selected.data;
  return readSelected(client, selected.data, { scope, taskId, id: assetId, view: 'text' });
}

export async function readProjectText(client, input) {
  const selected = projectTextSchema.safeParse(input);
  if (!selected.success) {
    fail(
      'invalid_arguments',
      'Choose one shared .txt file with the scope, ownerId and file id from its project.',
    );
  }
  const { scope, ownerId, assetId } = selected.data;
  return readSelected(client, selected.data, {
    scope,
    ownerId,
    id: assetId,
    source: 'project',
    view: 'text',
  });
}
