import { constants } from 'node:fs';
import { link, open, unlink } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import * as z from 'zod/v4';
import { CredentialStore } from './store.mjs';
import { operationIdSchema } from './commands.mjs';
import { AgentError, fail } from './errors.mjs';
import { uploadSession } from './upload-session.mjs';
import { memoryImageSchema } from './memory-image.mjs';
import {
  knowledgeFileType,
  knowledgeFileTypes,
  matchesAttachmentName,
} from './attachment-types.mjs';
import { readMemoryImagePixels } from './memory-image-pixels.mjs';
import { projectFileTypes, projectUploadOwner, validProjectFileName } from './project-files.mjs';

const memoryScope = z.string().regex(/^memory:[a-zA-Z0-9_-]{1,128}$/);
const mediaScope = z.string().regex(/^(memory|project):[a-zA-Z0-9_-]{1,128}$/);
const fileId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const types = [...projectFileTypes, ...knowledgeFileTypes];
export const mediaPrepareSchema = z
  .object({
    scope: mediaScope,
    file: z.string().min(1).max(4096),
    contentType: z.enum(types).optional(),
    purpose: z.enum(['pageCover', 'presentationVideo']).optional(),
    epoch: z.string().min(1).max(128),
  })
  .strict();
export const mediaActionSchema = z
  .object({
    scope: mediaScope,
    ownerId: fileId,
    id: operationIdSchema,
    action: z.enum(['inspect', 'publish', 'cancel', 'remove']),
  })
  .strict();
const destination = z.string().min(1).max(4096);
export const mediaDownloadSchema = z
  .object({
    scope: mediaScope,
    ownerId: fileId.optional(),
    id: fileId.describe('Published asset ID from the selected file.'),
    taskId: fileId.optional().describe('Required for a ticket file. Omit ownerId and source.'),
    source: z
      .literal('project')
      .optional()
      .describe('Only for a standalone project file with ownerId.'),
    file: destination,
    view: z.literal('preview').optional(),
  })
  .strict();
export const mediaCompareSchema = z
  .object({ scope: memoryScope, id: operationIdSchema, file: destination })
  .strict();
const parse = (schema, value) => {
  const result = schema.safeParse(value);
  if (!result.success) {
    fail(
      'invalid_arguments',
      'Check the selected project or Documentation scope, file ID and required media arguments.',
    );
  }
  return result.data;
};
export async function fileBytes(path) {
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > 15000000) {
      fail('invalid_arguments', 'Use a regular file between 1 and 15,000,000 bytes.');
    }
    // The extra byte detects growth without allocating 15 MB for every tiny file.
    const bytes = Buffer.alloc(stat.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const result = await handle.read(bytes, size, bytes.length - size, size);
      if (!result.bytesRead) {
        break;
      }
      size += result.bytesRead;
    }
    if (size > 15000000 || size !== stat.size) {
      fail('file_changed', 'The file changed while reading. Prepare it again.');
    }
    return bytes.subarray(0, size);
  } catch (error) {
    if (error instanceof AgentError) {
      throw error;
    }
    fail('invalid_arguments', 'Could not read a regular local media file.');
  } finally {
    await handle?.close();
  }
}
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Compare an explicitly selected local file with an existing authorized asset.
 * Current publications expose their verified digest, so equal images need no
 * download or upload. Legacy assets are compared with authenticated bytes. */
export async function compareMedia(client, value) {
  const input = parse(mediaCompareSchema, value),
    bytes = await fileBytes(resolve(input.file));
  const page = await client.get('resources', {
    scope: input.scope,
    collection: 'assets',
    id: input.id,
  });
  const asset = page?.items?.[0];
  if (
    page?.scope !== input.scope ||
    page.collection !== 'assets' ||
    page.items?.length !== 1 ||
    asset?.id !== input.id ||
    page.omittedIds?.length
  ) {
    fail('media_unavailable', 'The selected resource is not currently available.');
  }
  let remoteDigest = asset.data.sha256,
    downloaded = false;
  if (remoteDigest === undefined || remoteDigest === null) {
    const target = /^\/api\/v2\/media\/([a-zA-Z0-9_-]{1,128})\/([a-zA-Z0-9_-]{1,128})$/.exec(
      asset.data.url ?? '',
    );
    if (!target || target[2] !== input.id) {
      fail('invalid_response', 'The resource has an invalid authenticated media identity.');
    }
    const remote = await client.transport.request('/api/agents/v1/media/content', {
      query: { scope: input.scope, ownerId: target[1], id: input.id },
      binary: true,
      token: await client.accessToken(),
    });
    if (!Buffer.isBuffer(remote) || remote.length !== asset.data.sizeBytes) {
      fail('invalid_response', 'The resource download has an invalid size.');
    }
    remoteDigest = digest(remote);
    downloaded = true;
  }
  if (
    !/^[a-f0-9]{64}$/.test(remoteDigest) ||
    !Number.isSafeInteger(asset.data.sizeBytes) ||
    asset.data.sizeBytes < 1
  ) {
    fail('invalid_response', 'The resource has an invalid verified digest or size.');
  }
  const sourceSha256 = asset.data.sourceSha256;
  if (sourceSha256 !== null && sourceSha256 !== undefined && !/^[a-f0-9]{64}$/.test(sourceSha256)) {
    fail('invalid_response', 'The published asset has an invalid source digest.');
  }
  const sha256 = digest(bytes);
  const identical =
    sha256 === sourceSha256 || (sha256 === remoteDigest && bytes.length === asset.data.sizeBytes);
  return {
    scope: input.scope,
    assetId: input.id,
    revision: asset.revision,
    sha256,
    remoteSha256: remoteDigest,
    ...(sourceSha256 ? { sourceSha256 } : {}),
    identical,
    downloaded,
    recommendation: identical
      ? 'Reuse this assetId; no upload or revision is needed.'
      : 'Bytes differ. Inspect the visual or content change before preparing an authorized replacement.',
  };
}
const binding = (session) => ({
  origin: session.origin,
  connectionId: session.connection_id,
  profileId: session.profile_id,
  sessionId: session.session_id,
});
/** Private immutable local journal: retries reuse the same blob ID and digest.
 * No binary data, credentials or remote response text are written to this file.
 */
function validDocumentationFile(name, type, purpose) {
  if (!matchesAttachmentName(name, type)) {
    return false;
  }
  if (purpose === 'presentationVideo') {
    return type === 'video/mp4';
  }
  if (purpose === 'pageCover') {
    return ['image/png', 'image/jpeg', 'image/webp'].includes(type);
  }
  return purpose === undefined;
}

export class MediaJournal {
  constructor(client) {
    this.client = client;
  }
  store(id) {
    parse(operationIdSchema, id);
    return new CredentialStore({
      directory: join(this.client.store.directory, 'media', this.client.store.context),
      context: id,
    });
  }
  async prepare(value) {
    const input = parse(mediaPrepareSchema, value);
    const project = input.scope.startsWith('project:');
    const path = resolve(input.file);
    const fileName = basename(path);
    const extension = fileName.lastIndexOf('.') > 0 ? fileName.split('.').pop().toLowerCase() : '';
    const contentType = input.contentType ?? knowledgeFileType(extension);
    if (project && (input.purpose !== undefined || !validProjectFileName(fileName, contentType))) {
      fail(
        'invalid_arguments',
        'Use a supported image, PDF or plain text file with its matching extension and content type. Omit purpose for a shared project file.',
      );
    }
    if (!project && !validDocumentationFile(fileName, contentType, input.purpose)) {
      fail(
        'invalid_arguments',
        'Choose a supported file whose extension, content type and purpose match.',
      );
    }
    const session = await this.client.authorizedSession();
    const bytes = await fileBytes(path),
      id = randomUUID(),
      store = this.store(id);
    const ownerId = project
      ? await projectUploadOwner(this.client.transport, session.access_token, {
          scope: input.scope,
          expectedEpoch: input.epoch,
        })
      : undefined;
    await store.locked(() =>
      store.write({
        formatVersion: 1,
        binding: binding(session),
        ...(project ? { ownerId } : {}),
        path,
        input: {
          id,
          issuedAt: Date.now(),
          scope: input.scope,
          expectedEpoch: input.epoch,
          size: bytes.length,
          sha256: digest(bytes),
          contentType,
          fileName,
          kind: project ? 'project' : 'memory',
          ...(input.purpose ? { purpose: input.purpose } : {}),
        },
      }),
    );
    return {
      operationId: id,
      scope: input.scope,
      ...(project ? { ownerId } : {}),
      fileName,
      size: bytes.length,
      sha256: digest(bytes),
      ...(input.purpose ? { purpose: input.purpose } : {}),
      prepared: true,
    };
  }
  async upload(id) {
    const store = this.store(id);
    return store.locked(async () => {
      const value = await store.read();
      // A stale journal must not silently become a new kind of attachment.
      if (
        value?.input &&
        (!types.includes(value.input.contentType) ||
          !mediaScope.safeParse(value.input.scope).success ||
          (value.input.scope.startsWith('project:')
            ? value.input.kind !== 'project' ||
              !validProjectFileName(value.input.fileName, value.input.contentType) ||
              !fileId.safeParse(value.ownerId).success ||
              value.input.purpose !== undefined
            : value.input.kind !== 'memory' ||
              !validDocumentationFile(
                value.input.fileName,
                value.input.contentType,
                value.input.purpose,
              )))
      ) {
        fail('invalid_arguments', 'This upload type or purpose is no longer available.');
      }
      const session = await this.client.authorizedSession();
      if (
        !value ||
        value.formatVersion !== 1 ||
        value.input?.id !== id ||
        JSON.stringify(value.binding) !== JSON.stringify(binding(session))
      ) {
        fail('media_context_changed', 'Prepare a new upload in this authenticated context.');
      }
      const bytes = await fileBytes(value.path);
      if (bytes.length !== value.input.size || digest(bytes) !== value.input.sha256) {
        fail('file_changed', 'The prepared file changed; prepare a new operation.');
      }
      const transport = this.client.transport,
        token = session.access_token;
      const ownerId =
        value.input.kind === 'project'
          ? await projectUploadOwner(transport, token, value.input)
          : undefined;
      if (ownerId && ownerId !== value.ownerId) {
        fail('media_context_changed', 'The project owner changed after preparation.', {
          execution: 'not_started',
          remediation: 'Confirm the new destination before preparing another transfer.',
        });
      }
      const opened = uploadSession(
        await transport.request('/api/agents/v1/media/sessions', {
          method: 'POST',
          json: value.input,
          token,
        }),
        value.input,
      );
      if (ownerId && opened.ownerId !== ownerId) {
        fail('invalid_response', 'The upload session did not match the selected project owner.');
      }
      let finalSession = opened;
      const query = { scope: value.input.scope, ownerId: opened.ownerId, id };
      if (!opened.published) {
        if (opened.state === 'pending') {
          await transport.request('/api/agents/v1/media/content', {
            method: 'PUT',
            query,
            bytes,
            token,
          });
        }
        const published = uploadSession(
          await transport.request('/api/agents/v1/media/actions', {
            method: 'POST',
            json: { ...query, action: 'publish' },
            token,
          }),
          value.input,
          opened,
        );
        finalSession = published;
      }
      return {
        operationId: id,
        assetId: id,
        ownerId: opened.ownerId,
        scope: value.input.scope,
        published: true,
        fileName:
          value.input.purpose === 'pageCover' ? finalSession.fileName : value.input.fileName,
        size: finalSession.size,
        ...(value.input.purpose === 'pageCover'
          ? {
              purpose: value.input.purpose,
              sourceSha256: value.input.sha256,
              sourceSize: bytes.length,
            }
          : { sha256: value.input.sha256 }),
      };
    }, this.client.transport.signal);
  }
}
export async function mediaAction(client, value) {
  const input = parse(mediaActionSchema, value);
  if (input.scope.startsWith('project:') && input.action === 'remove') {
    fail('invalid_arguments', 'Only inspect, publish or cancel your own project upload.');
  }
  return client.transport.request('/api/agents/v1/media/actions', {
    method: 'POST',
    json: input,
    token: await client.accessToken(),
  });
}
/** Explicit destination only. Exclusive creation never overwrites existing files. */
export async function downloadMedia(client, value) {
  const { file, ...query } = parse(mediaDownloadSchema, value);
  const project = query.scope.startsWith('project:');
  const ticket = project && query.taskId && !query.ownerId && !query.source;
  const standalone = project && query.source === 'project' && query.ownerId && !query.taskId;
  const memory =
    !project &&
    query.ownerId &&
    !query.taskId &&
    !query.source &&
    operationIdSchema.safeParse(query.id).success;
  if (!ticket && !standalone && !memory) {
    fail(
      'invalid_arguments',
      'Use taskId alone for a ticket, source project with ownerId for a project file, or ownerId alone for Documentation.',
    );
  }
  if (ticket && !query.view) {
    return saveTicketOriginal(client, query, file);
  }
  const bytes = await client.transport.request('/api/agents/v1/media/content', {
    query,
    binary: true,
    token: await client.accessToken(),
  });
  return saveMediaFile(file, bytes);
}

/** Ticket originals can exceed the in-memory limit. Publish a complete file
 * exclusively after the bounded stream finishes, even if the request is interrupted. */
async function saveTicketOriginal(client, query, file) {
  const path = resolve(file);
  const temporary = join(dirname(path), '.tasker-' + randomUUID() + '.partial');
  const handle = await open(temporary, 'wx', 0o600);
  try {
    const { body, length } = await client.transport.request('/api/agents/v1/media/content', {
      query,
      binary: true,
      streamTicket: true,
      token: await client.accessToken(),
    });
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of body) {
      size += chunk.length;
      if (size > 200_000_000 || (length !== null && size > length)) {
        fail('invalid_response', 'The ticket attachment exceeded its declared size or 200 MB.');
      }
      await handle.writeFile(chunk);
      hash.update(chunk);
    }
    if (!size || (length !== null && size !== length)) {
      fail('invalid_response', 'The ticket attachment transfer was incomplete.');
    }
    await handle.sync();
    await link(temporary, path);
    return { file: path, size, sha256: hash.digest('hex') };
  } finally {
    await handle.close().finally(() => unlink(temporary));
  }
}

/** Bind a local preview to the same page, block and revision selection as MCP. */
export async function downloadPageImage(client, file, value) {
  if (typeof file !== 'string' || file.length < 1 || file.length > 4096) {
    fail('invalid_arguments', 'Choose a new file for the selected WebP image.');
  }
  const selection = memoryImageSchema.safeParse(value);
  if (!selection.success) {
    fail('invalid_arguments', 'Select one authorized page, image block and revision.');
  }
  const { bytes, metadata } = await readMemoryImagePixels(client, selection.data);
  return { ...metadata, ...(await saveMediaFile(file, bytes)) };
}

async function saveMediaFile(file, bytes) {
  const path = resolve(file);
  const handle = await open(path, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  return { file: path, size: bytes.length, sha256: digest(bytes) };
}
