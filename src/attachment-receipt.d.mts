export function attachmentPreview(
  command: unknown,
  result: unknown,
  localOperation?: () => { operationId: string; issuedAt: number },
): {
  scope: string;
  taskId: string;
  attachmentId: string;
  action: 'add' | 'replace' | 'remove';
  epoch: string;
  expectedRevision: string | null;
  archived: boolean;
  imageLimitBytes: number;
  fileLimitBytes: number;
  operationId: string;
  issuedAt: number;
} | null;

export function attachmentReceipt(
  command: unknown,
  result: unknown,
):
  | ({
      operationId: string;
      attachmentId: string;
      revision: string;
      releasedBytes: number;
      pendingRelease: boolean;
    } & ({ state: 'removed' } | { state: 'available'; assetId: string }))
  | null;
