import * as z from 'zod/v4';
import { projectFileTypes, validProjectFileName } from './project-files.mjs';
import { collaborationSchemas } from './collaboration.mjs';

// One wire contract for stdio, hosted MCP and the agent API. Never serialize
// a local path, access token or the selected host URL in the proof or receipt.
const { peerId } = collaborationSchemas.tasker_prepare_message.shape;
export const messageFileTarget = z
  .strictObject({
    ...collaborationSchemas.tasker_send_message.shape,
    attachmentId: z.uuid(),
  })
  .omit({ text: true });
export const messageFileName = z
  .string()
  .min(1)
  .max(200)
  .refine(
    (name) =>
      name === name.trim() &&
      !/[\p{Cc}\p{Cs}\p{Bidi_Control}\\/]/u.test(name) &&
      name.lastIndexOf('.') > 0 &&
      !!name.slice(0, name.lastIndexOf('.')).replaceAll('.', '').trim(),
  );
export const messageFileType = z.enum(projectFileTypes);
export const messageFileSelection = z
  .strictObject({ peerId, fileName: messageFileName, contentType: messageFileType })
  .refine((input) => validProjectFileName(input.fileName, input.contentType));
export const messageFileProof = z
  .strictObject({
    target: messageFileTarget,
    fileName: messageFileName,
    contentType: messageFileType,
    size: z.number().int().min(1).max(15_000_000),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .refine((input) => validProjectFileName(input.fileName, input.contentType));
export const messageFileReceipt = z.strictObject({
  peerId,
  attachmentId: z.uuid(),
  commandId: z.uuid(),
  state: z.literal('ready'),
});
export function matchesMessageFile(data, target) {
  const receipt = messageFileReceipt.safeParse(data);
  return (
    receipt.success &&
    receipt.data.peerId === target.peerId &&
    receipt.data.attachmentId === target.attachmentId &&
    receipt.data.commandId === target.commandId
  );
}
export function messageFileHeaders(proof) {
  const { fileName, contentType, size, sha256 } = messageFileProof.parse(proof);
  return {
    'x-file-name': encodeURIComponent(fileName),
    'x-file-type': contentType,
    'x-file-size': String(size),
    'x-file-sha256': sha256,
  };
}
