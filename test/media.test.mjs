import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MediaJournal, downloadMedia } from '../src/media.mjs';
import { Transport } from '../src/transport.mjs';
import { uploadSession } from '../src/upload-session.mjs';

test('only a normalized cover can change format and its published identity must match the stored object', () => {
  const input = { id: 'release-note', fileName: 'note.png', size: 393, purpose: 'pageCover' };
  const open = {
    id: input.id,
    ownerId: 'owner',
    size: 248,
    fileName: 'note.webp',
    state: 'stored',
    published: false,
  };
  const confirmed = { ...open, published: true };
  assert.deepEqual(uploadSession(confirmed, input, open), confirmed);
  for (const change of [
    { ownerId: 'another' },
    { state: 'pending' },
    { published: false },
    { fileName: 'other.webp' },
    { fileName: input.fileName },
    { size: 249 },
    { id: 'different' },
  ]) {
    assert.throws(() => uploadSession({ ...confirmed, ...change }, input, open), {
      code: 'invalid_response',
    });
  }
  assert.throws(() => uploadSession(open, { ...input, purpose: undefined }), {
    code: 'invalid_response',
  });
  assert.throws(() => uploadSession({ ...open, size: 800001 }, input), {
    code: 'invalid_response',
  });
});

test('media retry keeps one identity, rejects changed bytes and never follows server upload URLs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-media-'));
  try {
    const file = join(directory, 'drawing.txt');
    await writeFile(file, 'drawing');
    const calls = [];
    let opened,
      state = 'pending',
      published = false,
      lost = true;
    const session = {
      origin: 'https://api.example.test',
      connection_id: 'one',
      profile_id: 'profile',
      session_id: 'terminal',
      access_token: 'synthetic',
    };
    const client = {
      store: { directory, context: 'test' },
      authorizedSession: async () => session,
      transport: {
        request: async (path, input) => {
          calls.push({ path, ...input });
          if (path.endsWith('/sessions')) {
            opened ??= input.json;
            assert.deepEqual(input.json, opened);
            return {
              id: opened.id,
              ownerId: 'owner',
              size: opened.size,
              fileName: opened.fileName,
              state,
              published,
              uploadPath: 'https://untrusted.example/upload',
            };
          }
          if (path.endsWith('/content')) {
            assert.equal(input.bytes.toString(), 'drawing');
            state = 'stored';
            if (lost) {
              lost = false;
              throw Error('lost response');
            }
            return null;
          }
          published = true;
          return {
            id: opened.id,
            ownerId: 'owner',
            size: opened.size,
            fileName: opened.fileName,
            state,
            published: true,
          };
        },
      },
    };
    const journal = new MediaJournal(client),
      operation = await journal.prepare({
        scope: 'memory:one',
        epoch: 'epoch',
        file,
        contentType: 'text/plain',
      });
    await assert.rejects(journal.upload(operation.operationId), /lost/);
    const result = await journal.upload(operation.operationId);
    assert.equal(result.published, true);
    assert.equal((await journal.upload(operation.operationId)).assetId, result.assetId);
    assert.ok(calls.every((c) => c.path.startsWith('/api/agents/v1/media/')));
    assert.deepEqual(
      calls.map((c) => c.path.split('/').at(-1)),
      ['sessions', 'content', 'sessions', 'actions', 'sessions'],
    );
    published = false;
    for (const [status, code] of [
      ['cancelled', 'blob_cancelled'],
      ['deleted', 'media_removed'],
      ['deleting', 'media_removed'],
      ['other', 'invalid_response'],
    ]) {
      state = status;
      const before = calls.length;
      await assert.rejects(journal.upload(operation.operationId), { code });
      assert.equal(calls.length, before + 1);
    }
    state = 'stored';
    published = true;
    await writeFile(file, 'changed');
    await assert.rejects(journal.upload(operation.operationId), { code: 'file_changed' });
    await writeFile(file, 'drawing');
    session.profile_id = 'another';
    await assert.rejects(journal.upload(operation.operationId), { code: 'media_context_changed' });
    const link = join(directory, 'link');
    await symlink(file, link);
    await assert.rejects(
      journal.prepare({
        scope: 'memory:one',
        epoch: 'epoch',
        file: link,
        contentType: 'text/plain',
      }),
      { code: 'invalid_arguments' },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('private downloads are explicit, exclusive files; binary transport is bounded and uses delegated routes only', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-download-'));
  try {
    const transport = new Transport('https://api.example.test', {
      fetchImpl: async () => new Response('safe bytes'),
    });
    const client = { transport, accessToken: async () => 'synthetic' };
    const input = {
      scope: 'memory:one',
      ownerId: 'owner',
      id: '12345678-1234-1234-1234-123456789012',
      file: join(directory, 'copy'),
    };
    await downloadMedia(client, input);
    assert.equal(await readFile(input.file, 'utf8'), 'safe bytes');
    await assert.rejects(downloadMedia(client, input), { code: 'EEXIST' });
    await assert.rejects(
      transport.request('/api/agents/v1/commands', { bytes: Buffer.from('no') }),
      { code: 'invalid_arguments' },
    );
    await assert.rejects(
      transport.request('/api/agents/v1/media/content', { bytes: Buffer.alloc(15000001) }),
      { code: 'invalid_arguments' },
    );
    const oversized = new Transport('https://api.example.test', {
      fetchImpl: async () => new Response(Buffer.alloc(15000001)),
    });
    await assert.rejects(oversized.request('/api/agents/v1/media/content', { binary: true }), {
      code: 'invalid_response',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('Documentation originals infer allowed types before staging and reject conflicting claims', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-document-file-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const journal = new MediaJournal({
    store: { directory, context: 'qa' },
    authorizedSession: async () => ({
      origin: 'https://qa.example',
      connection_id: 'qa',
      profile_id: 'qa',
      session_id: 'qa',
    }),
    transport: {},
  });
  for (const suffix of ['html', 'htm']) {
    const file = join(directory, 'work.' + suffix);
    await writeFile(file, '<!doctype html><title>QA source</title>');
    for (const contentType of [undefined, 'text/html', 'text/plain']) {
      await assert.rejects(
        journal.prepare({ scope: 'memory:docs', epoch: 'epoch', file, contentType }),
        { code: 'invalid_arguments' },
      );
    }
  }
  for (const [name, contentType, contents] of [
    ['carte.v2.WEBP', 'image/webp', Buffer.from('524946460400000057454250', 'hex')],
    ['capture.png', 'image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
    ['book.jpg', 'image/jpeg', Buffer.from('ffd8ffe0', 'hex')],
    ['image.jpeg', 'image/jpeg', Buffer.from('ffd8ffe0', 'hex')],
    ['photo.avif', 'image/avif', Buffer.from('000000186674797061766966', 'hex')],
    ['scene.gif', 'image/gif', Buffer.from('GIF89a')],
    ['brief.pdf', 'application/pdf', Buffer.from('%PDF-1.6')],
    ['credits.txt', 'text/plain', 'Credits'],
    [
      'work.zip',
      'application/zip',
      Buffer.concat([Buffer.from('504b0506', 'hex'), Buffer.alloc(18)]),
    ],
    ['run.mp4', 'video/mp4', Buffer.from('000000186674797069736f6d', 'hex')],
    ['voice.m4a', 'audio/mp4', Buffer.from('00000018667479704d344120', 'hex')],
    ['mix.mp3', 'audio/mpeg', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(12)])],
    ['excerpt.aac', 'audio/aac', Buffer.from('fff15080017ffc', 'hex')],
  ]) {
    const file = join(directory, name);
    await writeFile(file, contents);
    const prepared = await journal.prepare({ scope: 'memory:docs', epoch: 'epoch', file });
    const saved = await journal.store(prepared.operationId).read();
    assert.equal(saved.input.contentType, contentType);
    assert.equal(saved.input.size, Buffer.byteLength(contents));
    assert.equal(saved.input.kind, 'memory');
    await assert.rejects(
      journal.prepare({
        scope: 'memory:docs',
        epoch: 'epoch',
        file,
        contentType: contentType === 'text/plain' ? 'image/png' : 'text/plain',
      }),
      { code: 'invalid_arguments' },
    );
  }
});

test('Documentation type checks run before authentication, file reads and resumed transfers', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-doc-types-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const journal = new MediaJournal({
    store: { directory, context: 'test' },
    authorizedSession: async () => assert.fail('no session needed'),
    transport: { request: () => assert.fail('no transfer allowed') },
  });
  const operationId = 'c71b4156-231e-452c-a9ae-f00107c0204f';
  const store = journal.store(operationId);
  for (const [fileName, contentType, purpose] of [
    ['work.html', 'text/plain'],
    ['guide.pdf', 'image/png'],
    ['cover.txt', 'text/plain', 'pageCover'],
    ['clip.png', 'image/png', 'presentationVideo'],
  ]) {
    const file = join(directory, fileName);
    const scope = 'memory:docs';
    const target = { scope, contentType, ...(purpose && { purpose }) };
    await assert.rejects(journal.prepare({ file, epoch: 'epoch', ...target }), {
      code: 'invalid_arguments',
    });
    const saved = {
      formatVersion: 1,
      path: file,
      input: { ...target, id: operationId, kind: 'memory', fileName },
    };
    await store.locked(() => store.write(saved));
    await assert.rejects(journal.upload(operationId), { code: 'invalid_arguments' });
    assert.deepEqual(await store.read(), saved);
  }
});

test('obsolete queued uploads stay untouched and cannot read or send the file', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-purpose-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const journal = new MediaJournal({
    store: { directory, context: 'test' },
    authorizedSession: async () => assert.fail('no session needed'),
    transport: { request: () => assert.fail('no transfer allowed') },
  });
  const operationId = '42910d44-b300-46e7-b907-3193acbe054c';
  const store = journal.store(operationId);
  for (const input of [
    { contentType: 'image/png', purpose: 'designVisual' },
    { contentType: 'text/html' },
  ]) {
    const old = {
      formatVersion: 1,
      path: join(directory, 'untouched'),
      input: { id: operationId, ...input },
    };
    await store.locked(() => store.write(old));
    await assert.rejects(journal.upload(operationId), { code: 'invalid_arguments' });
    assert.deepEqual(await store.read(), old);
  }
});
