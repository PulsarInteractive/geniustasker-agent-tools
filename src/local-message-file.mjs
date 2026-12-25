import { createHash } from 'node:crypto';
import { basename, resolve } from 'node:path';
import * as z from 'zod/v4';
import { collaborationRequest, collaborationSchemas } from './collaboration.mjs';
import { AgentError, fail } from './errors.mjs';
import { fileBytes } from './media.mjs';
import {
  messageFileProof,
  messageFileSelection,
  messageFileType,
  matchesMessageFile,
} from './message-file.mjs';

const file = z.string().min(1).max(4096);
export const localMessageSelection = z.strictObject({
  peerId: collaborationSchemas.tasker_prepare_message.shape.peerId,
  file,
  contentType: messageFileType,
});
export const localMessageUpload = z.strictObject({ ...messageFileProof.shape, file });
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
export async function prepareMessageFile(client, input) {
  const parsed = localMessageSelection.safeParse(input);
  if (!parsed.success) {
    fail('invalid_arguments', 'Choose one file and an existing contact.');
  }
  const { peerId, contentType } = parsed.data;
  const path = resolve(parsed.data.file);
  const fileName = basename(path);
  if (!messageFileSelection.safeParse({ peerId, contentType, fileName }).success) {
    fail('invalid_arguments', 'Choose a matching image, PDF or UTF-8 text file.');
  }
  const target = await collaborationRequest(client, 'tasker_prepare_message', {
    peerId,
    withFile: true,
  });
  const bytes = await fileBytes(path);
  return { target, fileName, contentType, size: bytes.length, sha256: digest(bytes) };
}
export async function uploadMessageFile(client, input) {
  const parsed = localMessageUpload.safeParse(input);
  if (!parsed.success) {
    fail('invalid_arguments', 'Reuse the exact prepared file and target.');
  }
  const { file: path, ...proof } = parsed.data;
  if (!messageFileProof.safeParse(proof).success || basename(resolve(path)) !== proof.fileName) {
    fail('file_changed', 'Prepare the selected file again.');
  }
  const bytes = await fileBytes(resolve(path));
  if (bytes.length !== proof.size || digest(bytes) !== proof.sha256) {
    fail('file_changed', 'The selected file changed. Prepare it again before uploading.');
  }
  const token = await client.accessToken();
  try {
    const data = await client.transport.request('/api/agents/v1/messages/files', {
      method: 'POST',
      token,
      query: proof.target,
      messageFile: proof,
      bytes,
    });
    if (!matchesMessageFile(data, proof.target)) {
      fail('invalid_response', 'Could not verify the staged message file.', {
        execution: 'unknown',
        remediation: 'Retry only the identical upload before sending.',
      });
    }
  } catch (error) {
    if (error instanceof AgentError) {
      throw error;
    }
    fail('upload_uncertain', 'The upload could not be confirmed.', {
      execution: 'unknown',
      remediation: 'Retry only this exact upload. No message was sent.',
    });
  }
  return { state: 'ready', target: proof.target };
}
