import type { ZodType } from 'zod/v4';
export type MessageFileTarget = {
  peerId: string;
  epoch: string;
  generation: number;
  issuedAt: number;
  commandId: string;
  attachmentId: string;
};
export type MessageFileProof = {
  target: MessageFileTarget;
  fileName: string;
  contentType: string;
  size: number;
  sha256: string;
};
export const messageFileTarget: ZodType<MessageFileTarget>;
export const messageFileSelection: ZodType<{
  peerId: string;
  fileName: string;
  contentType: string;
}>;
export const messageFileProof: ZodType<MessageFileProof>;
export function matchesMessageFile(data: unknown, target: MessageFileTarget): boolean;
export function messageFileHeaders(proof: MessageFileProof): Record<string, string>;
