import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, unlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { prepareTicketUpload, uploadTicketAttachment } from '../src/attachment-upload.mjs';
import { ticketStorageRequest } from '../src/ticket-storage.mjs';
import { CredentialStore } from '../src/store.mjs';

const target = { scope: 'project:synthetic', taskId: 'task', attachmentId: randomUUID() };
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

const previewFields = (json) => ({
  ...json,
  epoch: 'board-1',
  expectedRevision: json.action === 'add' ? null : '7',
  archived: false,
  imageLimitBytes: 12000,
  fileLimitBytes: 120000,
});

test('the first preview carries one exact link and returns a usable operation even during rollout', async () => {
  const params = { scope: target.scope, taskId: target.taskId };
  const previews = [];
  const cli = {
    accessToken: async () => 'fixture',
    transport: {
      request: async (route, { json }) => {
        assert.equal(route, '/api/agents/v1/storage/attachments/preview');
        previews.push(json);
        return previewFields(json);
      },
    },
  };
  for (const action of ['replace', 'remove']) {
    await assert.rejects(
      ticketStorageRequest(cli, 'attachment preview', { ...params, action }),
      (e) => e.code === 'invalid_arguments',
    );
  }
  assert.equal(previews.length, 0);
  for (const action of ['add', 'replace', 'remove']) {
    const input = { ...(action === 'add' ? params : target), action };
    const before = Date.now();
    const result = await ticketStorageRequest(cli, 'attachment preview', input);
    assert.deepEqual(previews.at(-1), { ...input, attachmentId: result.attachmentId });
    assert.match(result.attachmentId, /^[0-9a-f-]{36}$/);
    if (action !== 'add') {
      assert.equal(result.attachmentId, target.attachmentId);
    }
    assert.match(result.operationId, /^[0-9a-f-]{36}$/);
    assert.notEqual(result.operationId, result.attachmentId);
    assert.ok(result.issuedAt >= before && result.issuedAt <= Date.now());
  }
  assert.equal(previews.length, 3);
});

test('a preview preserves server time and rejects drift before an upload or link change', async () => {
  const parameters = { ...target, action: 'replace' };
  const good = { ...previewFields(parameters), operationId: randomUUID(), issuedAt: 1515151515151 };
  const preview = (reply) =>
    ticketStorageRequest(
      {
        accessToken: async () => 'fixture',
        transport: { request: async () => reply },
      },
      'attachment preview',
      parameters,
    );
  assert.deepEqual(await preview({ ...good, unknown: 'discard' }), good);
  for (const change of [
    { attachmentId: randomUUID() },
    { scope: 'project:else' },
    { taskId: 'other' },
    { action: 'add' },
    { epoch: '' },
    { expectedRevision: null },
    { operationId: undefined },
    { issuedAt: undefined },
    { operationId: 'replaced' },
    { issuedAt: -1 },
    { archived: 'false' },
    { fileLimitBytes: null },
    { imageLimitBytes: -1 },
  ]) {
    await assert.rejects(preview({ ...good, ...change }), (e) => e.code === 'invalid_response');
  }
});

test('validate the asset for each link action before accessing the account or making a request', async () => {
  const calls = [];
  let auth = 0;
  const cli = {
    accessToken: async () => {
      auth++;
      return 'fixture';
    },
    transport: {
      request: async (route, options) => {
        calls.push([route, options.json]);
        return {
          ...options.json,
          state: options.json.action === 'remove' ? 'removed' : 'available',
          revision: '4',
          releasedBytes: 0,
          pendingRelease: false,
        };
      },
    },
  };
  for (const action of ['add', 'replace', 'remove']) {
    const data = {
      ...target,
      action,
      epoch: 'synthetic',
      expectedRevision: action === 'add' ? null : '3',
      operationId: randomUUID(),
      issuedAt: Date.now(),
    };
    const asset = { assetId: randomUUID() };
    const refused = [
      { assetId: null },
      { assetId: '' },
      { assetId: 'not-an-asset' },
      action === 'remove' ? asset : {},
    ];
    const previous = calls.length;
    for (const extra of refused) {
      await assert.rejects(
        ticketStorageRequest(cli, 'attachment ' + action, { ...data, ...extra }),
        (e) => e.code === 'invalid_arguments',
      );
    }
    assert.equal(auth, previous);
    assert.equal(calls.length, previous);
    const valid = action === 'remove' ? data : { ...data, ...asset };
    await ticketStorageRequest(cli, 'attachment ' + action, valid);
    assert.deepEqual(calls.at(-1), ['/api/agents/v1/storage/attachments/' + action, valid]);
  }
});

test('receipt proves the selected file and link action even without a storage listing', async () => {
  for (const action of ['add', 'replace', 'remove']) {
    const data = {
      ...target,
      action,
      epoch: 'synthetic',
      expectedRevision: action === 'add' ? null : '3',
      operationId: randomUUID(),
      issuedAt: Date.now(),
      ...(action === 'remove' ? {} : { assetId: randomUUID() }),
    };
    const good = {
      operationId: data.operationId,
      attachmentId: data.attachmentId,
      revision: '4',
      releasedBytes: 0,
      pendingRelease: false,
      ...(action === 'remove'
        ? { state: 'removed' }
        : { state: 'available', assetId: data.assetId }),
    };
    let reply,
      calls = 0;
    const client = {
      accessToken: async () => 'synthetic',
      transport: {
        request: async (route, { json }) => {
          calls++;
          assert.equal(route, '/api/agents/v1/storage/attachments/' + action);
          assert.deepEqual(json, data);
          return reply;
        },
      },
    };
    const send = () => ticketStorageRequest(client, 'attachment ' + action, data);
    for (const altered of [
      { assetId: randomUUID() },
      ...(action === 'remove' ? [] : [{ assetId: undefined }, { assetId: null }]),
      { state: action === 'remove' ? 'available' : 'removed' },
      { state: undefined },
      { revision: ' ' },
      { attachmentId: randomUUID() },
      { operationId: randomUUID() },
      { releasedBytes: -1 },
      { pendingRelease: 'no' },
    ]) {
      reply = { ...good, ...altered, private: 'PRIVATE-SENTINEL' };
      const before = calls;
      await assert.rejects(send(), (e) => {
        assert.equal(e.code, 'invalid_response');
        assert.equal(e.details.execution, 'unknown');
        assert.match(e.remediation, /same attachment/i);
        assert.equal(e.retryable, true);
        assert.ok(!JSON.stringify(e).includes('PRIVATE-SENTINEL'));
        return true;
      });
      assert.equal(calls, before + 1);
    }
    reply = { ...good, private: 'PRIVATE-SENTINEL' };
    assert.deepEqual(await send(), good);
  }
});

test('one selected item and unchanged receipt identify an attachment operation', async () => {
  const requests = [];
  const cli = {
    get: async (route, q) => ({ route, q }),
    accessToken: async () => 'fixture',
    transport: {
      request: async (route, options) => {
        requests.push([route, options.json]);
        return {
          ...options.json,
          state: options.json.action === 'remove' ? 'removed' : 'available',
          revision: '4',
          releasedBytes: 0,
          pendingRelease: true,
        };
      },
    },
  };
  const data = {
    ...target,
    action: 'replace',
    epoch: 'synthetic',
    expectedRevision: '3',
    operationId: randomUUID(),
    issuedAt: Date.now(),
    assetId: randomUUID(),
  };
  assert.equal((await ticketStorageRequest(cli, 'attachment replace', data)).revision, '4');
  const refused = (e) => e.code === 'invalid_arguments';
  await assert.rejects(
    ticketStorageRequest(cli, 'storage selection', { scope: target.scope, taskIds: ['a', 'b'] }),
    refused,
  );
  await assert.rejects(
    ticketStorageRequest(cli, 'storage selection', {
      scope: target.scope,
      taskIds: ['a'],
      attachmentIds: ['a'],
    }),
    refused,
  );
  await assert.rejects(
    ticketStorageRequest(cli, 'attachment remove', { ...data, action: 'remove' }),
    refused,
  );
  await assert.rejects(
    ticketStorageRequest(cli, 'attachment remove', { ...data, action: 'replace' }),
    refused,
  );
  await assert.rejects(
    ticketStorageRequest(cli, 'attachment replace', { ...data, assetId: undefined }),
    refused,
  );
  assert.equal(requests.length, 1);
  cli.transport.request = async () => ({
    ...data,
    operationId: randomUUID(),
    revision: '4',
    releasedBytes: 0,
    pendingRelease: false,
  });
  await assert.rejects(
    ticketStorageRequest(cli, 'attachment replace', data),
    (e) => e.code === 'invalid_response',
  );
});

test('ticket metadata is checked before authentication, file reads or upload', async () => {
  const client = { authorizedSession: async () => assert.fail('Unexpected session request') };
  for (const [file, contentType] of [
    ['clip.mov', 'video/mp4'],
    ['clip.mp4', 'video/quicktime'],
    ['notes.pdf', 'text/plain'],
    ['slides.pptx', 'application/zip'],
    ['notes.html', 'text/html'],
    ['audio.m4a', 'audio/mp4'],
    ['bad\nname.txt', 'text/plain'],
  ]) {
    await assert.rejects(
      prepareTicketUpload(client, { ...target, file, epoch: 'synthetic', contentType }),
      { code: 'invalid_arguments' },
    );
  }
});

test('ticket preparation preserves aliases and rechecks older saved metadata before uploading', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-name-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'Preview.M4v');
  await writeFile(file, 'fixture');
  const store = new CredentialStore({ directory: join(directory, 'creds') });
  const client = {
    store,
    authorizedSession: async () => ({
      origin: 'https://fixture.invalid',
      connection_id: 'a',
      profile_id: 'b',
      session_id: 'c',
    }),
    transport: { request: async () => assert.fail('Unexpected transfer') },
  };
  const prepared = await prepareTicketUpload(client, {
    ...target,
    file,
    epoch: 'synthetic',
    replaceRevision: '4',
    contentType: 'video/mp4',
  });
  assert.equal(prepared.fileName, 'Preview.M4v');
  const journal = new CredentialStore({
    directory: join(store.directory, 'attachments', store.context),
    context: prepared.operationId,
  });
  const saved = await journal.read();
  saved.input.contentType = 'video/quicktime';
  await journal.write(saved);
  await assert.rejects(uploadTicketAttachment(client, prepared.operationId), {
    code: 'invalid_arguments',
  });
});

test('interrupt and resume verified 8 MiB parts and retain the original until an explicit attachment change', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-attachment-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'training.mp4'),
    bytes = Buffer.alloc(17_000_000, 37);
  await writeFile(file, bytes);
  const session = {
    origin: 'https://test.invalid',
    connection_id: 'c',
    profile_id: 'p',
    session_id: 's',
    access_token: 'fixture',
  };
  const parts = new Map();
  let cutoff = true,
    published = false,
    links = 0;
  const input = {
    ...target,
    file,
    epoch: 'synthetic',
    replaceRevision: '4',
    contentType: 'video/mp4',
  };
  const requests = [];
  const client = () => ({
    store: new CredentialStore({ directory: join(directory, 'creds') }),
    authorizedSession: async () => session,
    transport: {
      request: async (path, options) => {
        const route = path.split('attachment-uploads/')[1];
        requests.push(route);
        assert.equal(options.token, 'fixture');
        if (route === 'sessions') {
          assert.equal(options.json.sha256, hash(bytes));
          assert.equal(options.json.replaceRevision, '4');
          assert.equal(options.json.fileName, 'training.mp4');
          return {
            id: options.json.id,
            size: bytes.length,
            ownerId: 'owner',
            fileName: 'training.mp4',
            state: published ? 'stored' : 'pending',
            published,
          };
        }
        assert.equal(options.query.attachmentId, target.attachmentId);
        assert.equal(options.query.replaceRevision, '4');
        if (route === 'parts') {
          return { parts: [...parts.keys()], partSize: 8388608, complete: false };
        }
        if (route.startsWith('parts/')) {
          const n = Number(route.slice(6));
          assert.equal(options.partSha256, hash(options.bytes));
          if (n === 2 && cutoff) {
            cutoff = false;
            throw Error('fixture disconnect');
          }
          parts.set(n, Buffer.from(options.bytes));
          return { complete: false };
        }
        if (route === 'complete') {
          assert.equal(hash(Buffer.concat([...parts.values()])), hash(bytes));
          return { complete: true };
        }
        if (route === 'publish') {
          published = true;
          return {
            id: options.query.id,
            ownerId: 'owner',
            size: bytes.length,
            fileName: 'training.mp4',
            state: 'stored',
            published,
          };
        }
        links++;
        throw Error('Unexpected task mutation');
      },
    },
  });
  const prepared = await prepareTicketUpload(client(), input);
  await assert.rejects(
    uploadTicketAttachment(client(), prepared.operationId),
    /fixture disconnect/,
  );
  assert.deepEqual([...parts.keys()], [1]);
  assert.equal(
    (await uploadTicketAttachment(client(), prepared.operationId)).assetId,
    prepared.operationId,
  );
  assert.equal(requests.filter((op) => op === 'parts/1').length, 1);
  await unlink(file);
  assert.equal((await uploadTicketAttachment(client(), prepared.operationId)).published, true);
  assert.equal(links, 0);
  session.profile_id = 'another';
  await assert.rejects(
    uploadTicketAttachment(client(), prepared.operationId),
    (e) => e.code === 'media_context_changed',
  );
});

test('changed local original fails before bytes or a replacement are sent', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-changed-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'note.txt');
  await writeFile(file, 'v1');
  const calls = [];
  const client = {
    store: new CredentialStore({ directory: join(directory, 'creds') }),
    authorizedSession: async () => ({
      origin: 'https://fixture.invalid',
      connection_id: 'a',
      profile_id: 'b',
      session_id: 'c',
      access_token: 'test',
    }),
    transport: {
      request: async (route, options) => {
        calls.push(route);
        return {
          id: options.json.id,
          size: 2,
          ownerId: 'owner',
          fileName: 'note.txt',
          state: 'pending',
          published: false,
        };
      },
    },
  };
  const prepared = await prepareTicketUpload(client, {
    ...target,
    file,
    epoch: 'synthetic',
    contentType: 'text/plain',
  });
  await writeFile(file, 'v2');
  await assert.rejects(
    uploadTicketAttachment(client, prepared.operationId),
    (e) => e.code === 'file_changed',
  );
  assert.equal(calls.length, 1);
});

test('a ticket upload resumes publication without its original file or any repeated transfer', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'tasker-stored-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'release.txt');
  await writeFile(file, 'v1');
  const calls = [];
  let state = 'pending',
    published = false;
  const client = {
    store: new CredentialStore({ directory: join(directory, 'creds') }),
    authorizedSession: async () => ({
      origin: 'https://fixture.invalid',
      connection_id: 'a',
      profile_id: 'b',
      session_id: 'c',
      access_token: 'test',
    }),
    transport: {
      request: async (route, options) => {
        const step = route.split('/').at(-1);
        calls.push(step);
        if (step === 'content') {
          assert.equal(options.bytes.toString(), 'v1');
          state = 'stored';
          throw Error('reply lost');
        }
        if (step === 'publish') {
          assert.equal(state, 'stored');
          published = true;
        } else {
          assert.equal(step, 'sessions');
        }
        return {
          id: options.json?.id ?? options.query.id,
          fileName: 'release.txt',
          size: 2,
          ownerId: 'owner',
          state,
          published,
        };
      },
    },
  };
  const prepared = await prepareTicketUpload(client, {
    ...target,
    file,
    epoch: 'synthetic',
    contentType: 'text/plain',
  });
  const resume = () => uploadTicketAttachment(client, prepared.operationId);
  await assert.rejects(resume(), /reply lost/);
  await unlink(file);
  const completed = await resume();
  assert.equal(completed.published, true);
  assert.deepEqual(await resume(), completed);
  assert.deepEqual(calls, ['sessions', 'content', 'sessions', 'publish', 'sessions']);
  published = false;
  for (const [status, code] of [
    ['cancelled', 'blob_cancelled'],
    ['deleted', 'media_removed'],
    ['deleting', 'media_removed'],
    ['unknown', 'invalid_response'],
    [undefined, 'invalid_response'],
  ]) {
    state = status;
    const before = calls.length;
    await assert.rejects(resume(), { code });
    assert.deepEqual(calls.slice(before), ['sessions']);
  }
  state = 'pending';
  published = true;
  await assert.rejects(resume(), { code: 'invalid_response' });
});
