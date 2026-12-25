import * as z from 'zod/v4';

const preview = z.object({
  scope: z.string().min(1),
  taskId: z.string().min(1),
  attachmentId: z.uuid(),
  action: z.enum(['add', 'replace', 'remove']),
  epoch: z.string().refine((value) => value.trim().length > 0),
  expectedRevision: z
    .string()
    .refine((value) => value.trim().length > 0)
    .nullable(),
  archived: z.boolean(),
  imageLimitBytes: z.int32().nonnegative(),
  fileLimitBytes: z.int32().nonnegative(),
  operationId: z.uuid().optional(),
  issuedAt: z.int().nonnegative().optional(),
});

/** Validate the returned target before presenting a file choice for approval. */
export function attachmentPreview(command, result, localOperation) {
  const parsed = preview.safeParse(result);
  if (!parsed.success) {
    return null;
  }
  const data = parsed.data;
  if (
    data.scope !== command.scope ||
    data.taskId !== command.taskId ||
    data.action !== command.action ||
    (command.attachmentId !== undefined && data.attachmentId !== command.attachmentId) ||
    (command.attachmentId === undefined && command.action !== 'add') ||
    (data.action === 'add') !== (data.expectedRevision === null)
  ) {
    return null;
  }
  // An installed client can reach the previous Worker during a rollout.
  // Only a complete pre-clock preview can use a caller-generated operation.
  if (
    !Object.hasOwn(result, 'operationId') &&
    !Object.hasOwn(result, 'issuedAt') &&
    localOperation
  ) {
    return { ...data, ...localOperation() };
  }
  if (!data.operationId || data.issuedAt === undefined) {
    return null;
  }
  return data;
}

/**
 * The link receipt is the only confirmation when a connection may attach a
 * file but cannot list storage. Return only fields verified for this command.
 */
export function attachmentReceipt(command, result) {
  if (
    !command ||
    !result ||
    typeof command.operationId !== 'string' ||
    !command.operationId ||
    typeof command.attachmentId !== 'string' ||
    !command.attachmentId ||
    result.operationId !== command.operationId ||
    result.attachmentId !== command.attachmentId ||
    typeof result.revision !== 'string' ||
    !result.revision.trim() ||
    !Number.isSafeInteger(result.releasedBytes) ||
    result.releasedBytes < 0 ||
    typeof result.pendingRelease !== 'boolean'
  ) {
    return null;
  }

  const remove = command.action === 'remove';
  if (remove) {
    if (result.state !== 'removed' || (result.assetId !== undefined && result.assetId !== null)) {
      return null;
    }
  } else if (
    !['add', 'replace'].includes(command.action) ||
    result.state !== 'available' ||
    typeof command.assetId !== 'string' ||
    !command.assetId ||
    result.assetId !== command.assetId
  ) {
    return null;
  }

  return {
    operationId: result.operationId,
    attachmentId: result.attachmentId,
    revision: result.revision,
    state: result.state,
    ...(remove ? {} : { assetId: result.assetId }),
    releasedBytes: result.releasedBytes,
    pendingRelease: result.pendingRelease,
  };
}
