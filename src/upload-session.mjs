import { fail } from './errors.mjs';

// The service reopens the exact operation, including its source digest and
// destination. A stored object can finish publication without sending bytes.
export function uploadSession(session, input, opened) {
  function invalid() {
    fail('invalid_response', 'The transfer receipt did not match the prepared file.', {
      remediation: 'Check the destination before resuming the same operation.',
    });
  }
  if (
    !session ||
    session.id !== input.id ||
    typeof session.ownerId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(session.ownerId) ||
    (opened && session.ownerId !== opened.ownerId) ||
    typeof session.published !== 'boolean'
  ) {
    invalid();
  }

  if (['cancelled', 'deleting', 'deleted'].includes(session.state)) {
    const cancelled = session.state === 'cancelled';
    fail(
      cancelled ? 'blob_cancelled' : 'media_removed',
      cancelled ? 'This upload was cancelled.' : 'This file was removed.',
      {
        status: 409,
        remediation:
          'Check the destination and request confirmation before preparing another file.',
      },
    );
  }
  if (
    !['pending', 'stored'].includes(session.state) ||
    (session.published && session.state !== 'stored') ||
    (opened && !session.published) ||
    !Number.isSafeInteger(session.size) ||
    session.size < 1 ||
    typeof session.fileName !== 'string' ||
    !session.fileName ||
    session.fileName.length > 200
  ) {
    invalid();
  }

  // Page covers alone can change size and extension during normalization.
  const source = input.size === session.size && input.fileName === session.fileName;
  const cover = input.purpose === 'pageCover';
  const normalized =
    cover && session.size <= 800000 && session.fileName.toLowerCase().endsWith('.webp');
  if (
    (!source && !normalized) ||
    (cover && session.state === 'stored' && !normalized) ||
    (opened?.state === 'stored' &&
      (opened.size !== session.size || opened.fileName !== session.fileName))
  ) {
    invalid();
  }
  return session;
}
