import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, lstat, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CommandJournal, commandHelp, validateCommand, readCommandFile } from '../src/commands.mjs';
import { credentials } from '../src/client.mjs';
import { main } from '../src/cli.mjs';
import { fixture, tokens, origin } from './helpers.mjs';

const draft = () => ({
  scope: 'project:work',
  epoch: 'test-epoch',
  id: randomUUID(),
  expectedRevision: null,
  kind: 'task.create',
  data: { title: 'Prepare release', owner: 'owner' },
});
const receipt = (input) => ({
  operationId: input.operationId,
  scope: input.scope,
  epoch: input.epoch,
  kind: input.kind,
  cursor: '3',
  items: [{ id: input.id, revision: '3', collection: 'tasks', deleted: false }],
  affectedCollections: ['tasks'],
});

test('ticket questions require real context and a bounded audience before submission', () => {
  const data = {
    task: 't',
    question: 'Which review?',
    answerKind: 'Text',
    eligibleUsers: ['jane'],
    closesAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const send = (patch) =>
    validateCommand({
      ...draft(),
      kind: 'question.create',
      operationId: randomUUID(),
      issuedAt: Date.now(),
      data: { ...data, ...patch },
    });
  const full = Array.from({ length: 50 }, (_, i) => 'member-' + i);
  assert.equal(send({ eligibleUsers: full }).kind, 'question.create');
  assert.equal(send({ answerKind: 'YesNo', anonymous: true }).kind, 'question.create');
  assert.equal(send({ answerKind: 'Choices', options: ['A', 'B'] }).kind, 'question.create');
  for (const patch of [
    { eligibleUsers: [] },
    { eligibleUsers: [...full, 'other'] },
    { eligibleUsers: ['jane', 'jane'] },
    { task: '' },
    { closesAt: 'no' },
    { anonymous: true },
    { answerKind: 'Choices', options: ['A', 'a '] },
    { answerKind: 'YesNo', options: ['A', 'B'] },
  ]) {
    assert.throws(() => send(patch), { code: 'invalid_arguments' });
  }
});

test('recurrences accept minutes and cannot set the task day estimate', () => {
  for (const kind of ['schedule.create', 'schedule.update']) {
    const command = {
      ...draft(),
      kind,
      operationId: randomUUID(),
      issuedAt: Date.now(),
      expectedRevision: kind === 'schedule.create' ? null : '7',
    };
    const check = (data) => validateCommand({ ...command, data });
    for (const occurrenceMinutes of [null, 1, 15, 30, 240, 10080]) {
      assert.equal(check({ occurrenceMinutes }).data.occurrenceMinutes, occurrenceMinutes);
    }
    for (const occurrenceMinutes of ['15', 0, 0.1, 10081]) {
      assert.throws(() => check({ occurrenceMinutes }));
    }
    assert.throws(() => check({ estimateDays: 2 }));
  }
});

test('project tag commands use revisions and cannot carry task or server-owned fields', () => {
  const command = {
    ...draft(),
    kind: 'tag.create',
    data: { name: 'Custom' },
    operationId: randomUUID(),
    issuedAt: Date.now(),
  };
  assert.equal(validateCommand(command).kind, 'tag.create');
  assert.equal(
    validateCommand({
      ...command,
      kind: 'tag.update',
      expectedRevision: '2',
      data: { name: 'Renamed' },
    }).data.name,
    'Renamed',
  );
  assert.equal(
    validateCommand({ ...command, kind: 'tag.delete', expectedRevision: '3', data: {} }).kind,
    'tag.delete',
  );
  for (const patch of [
    { scope: 'memory:work' },
    { data: { name: 'Custom', group: 'another-project' } },
    { kind: 'tag.delete', data: { tags: [] }, expectedRevision: '3' },
    { kind: 'tag.update', expectedRevision: null },
  ]) {
    assert.throws(() => validateCommand({ ...command, ...patch }), { code: 'invalid_arguments' });
  }
});

test('Memory creation explains UUID identity locally without rejecting stable page source IDs', () => {
  const id = randomUUID();
  const command = {
    ...draft(),
    kind: 'memory.create',
    scope: `memory:${id}`,
    epoch: id,
    id,
    operationId: randomUUID(),
    issuedAt: Date.now(),
    data: { title: 'Reference library' },
  };
  assert.equal(validateCommand(command).id, id);
  assert.throws(
    () =>
      validateCommand({
        ...command,
        id: 'source-id',
        scope: 'memory:source-id',
        epoch: 'source-id',
      }),
    (error) => error.code === 'invalid_arguments' && error.message.includes('UUID v4'),
  );
  assert.throws(() => validateCommand({ ...command, epoch: 'different' }), {
    code: 'invalid_arguments',
  });
  assert.equal(
    validateCommand({
      ...command,
      kind: 'memory.page.create',
      id: 'stable-page',
      data: { title: 'Reference', path: 'brand/reference', sourceId: 'source/document' },
    }).id,
    'stable-page',
  );
});

test('prepare is local and private; lost replies retain immutable requests for an explicit safe retry', async (t) => {
  const requests = [];
  const f = await fixture(t, async (url, options) => {
    assert.equal(url.pathname, '/api/agents/v1/commands');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    requests.push(JSON.parse(options.body));
    if (requests.length === 1) {
      throw new Error('Simulated lost reply after commit');
    }
    return Response.json(receipt(requests.at(-1)));
  });
  const journal = new CommandJournal(f.client),
    prepared = await journal.prepare(draft());
  assert.equal(requests.length, 0);
  const path = journal.store(prepared.operationId).path;
  assert.equal((await lstat(path)).mode & 0o777, 0o600);
  assert.ok(!(await readFile(path, 'utf8')).includes('gta1.'));
  await assert.rejects(
    journal.retry(prepared.operationId),
    (error) =>
      error.code === 'network_unavailable' &&
      error.details.execution === 'unknown' &&
      error.details.operationId === prepared.operationId,
  );
  assert.equal((await journal.inspect(prepared.operationId)).state, 'uncertain');
  const result = await journal.retry(prepared.operationId);
  assert.equal(result.source, 'server');
  assert.deepEqual(requests[0], requests[1]);
  assert.equal((await journal.inspect(prepared.operationId)).state, 'confirmed');
  assert.equal((await journal.retry(prepared.operationId)).source, 'local_receipt');
  assert.equal(requests.length, 2);
  await assert.rejects(
    journal.execute({ ...prepared.request, data: { title: 'Different content' } }),
    { code: 'idempotency_mismatch' },
  );
  assert.equal(requests.length, 2);
});

test('a saved operation cannot cross profile, connection, session or environment after a replacement login', async (t) => {
  const f = await fixture(t, () => assert.fail('no network'));
  const journal = new CommandJournal(f.client),
    prepared = await journal.prepare(draft());
  for (const field of ['profile_id', 'connection_id', 'session_id']) {
    await f.store.locked(() =>
      f.store.write(credentials({ ...tokens(), [field]: 'replacement' }, origin)),
    );
    await assert.rejects(journal.retry(prepared.operationId), {
      code: 'operation_identity_mismatch',
    });
  }
  assert.equal((await journal.inspect(prepared.operationId)).state, 'prepared');
});

test('malformed success receipts remain uncertain; conflicts preserve the exact rejected request and never auto-retry', async (t) => {
  let calls = 0;
  const f = await fixture(t, async () => {
    calls++;
    return Response.json({ private: 'provider data' });
  });
  const journal = new CommandJournal(f.client),
    first = await journal.prepare(draft());
  await assert.rejects(journal.retry(first.operationId), { code: 'invalid_response' });
  assert.equal(calls, 1);
  assert.equal((await journal.inspect(first.operationId)).state, 'uncertain');
  f.transport.fetch = async () => {
    calls++;
    return Response.json(
      {
        error: {
          code: 'revision_conflict',
          message: 'Read the record again.',
          remediation: 'reread_record',
          retryable: false,
          execution: 'unknown',
        },
      },
      { status: 409 },
    );
  };
  const second = await journal.prepare({ ...draft(), kind: 'task.update', expectedRevision: '3' });
  await assert.rejects(
    journal.retry(second.operationId),
    (error) =>
      error.code === 'revision_conflict' &&
      error.status === 409 &&
      error.details.operationId === second.operationId,
  );
  assert.equal(calls, 2);
  assert.deepEqual((await journal.inspect(second.operationId)).request, second.request);
});

test('command inputs reject malformed revisions, hidden author fields, oversize content and unsafe file kinds', async (t) => {
  const f = await fixture(t, () => assert.fail('no network'));
  const base = { ...draft(), operationId: randomUUID(), issuedAt: Date.now() };
  for (const patch of [
    { operationId: '../../file' },
    { data: { creator: 'other' } },
    { kind: 'arbitrary.write' },
    { expectedRevision: '1' },
    { kind: 'task.update', expectedRevision: null },
    { data: { title: '界'.repeat(50000) } },
  ]) {
    assert.throws(() => validateCommand({ ...base, ...patch }), { code: 'invalid_arguments' });
  }
  const path = join(f.directory, 'request.json');
  await writeFile(path, JSON.stringify(base));
  assert.deepEqual(await readCommandFile(path), base);
  const linked = join(f.directory, 'linked.json');
  await symlink(path, linked);
  await assert.rejects(readCommandFile(linked), { code: 'invalid_arguments' });
  await assert.rejects(readCommandFile(f.directory), { code: 'invalid_arguments' });
});

test('CLI prepare/retry/inspect operates on files without putting text or tokens into arguments', async (t) => {
  const f = await fixture(t, async (_url, options) =>
    Response.json(receipt(JSON.parse(options.body))),
  );
  const path = join(f.directory, 'draft.json');
  await writeFile(path, JSON.stringify(draft()));
  let stdout = '',
    stderr = '';
  const output = {
    directory: f.directory,
    fetchImpl: f.transport.fetch,
    stdout: {
      write: (text) => {
        stdout += text;
      },
    },
    stderr: {
      write: (text) => {
        stderr += text;
      },
    },
  };
  const run = async (args) => {
    stdout = '';
    stderr = '';
    const code = await main([...args, '--origin', origin, '--allow-local', '--json'], output);
    assert.equal(code, 0, stderr);
    return JSON.parse(stdout).data;
  };
  const prepared = await run(['commands', 'prepare', '--file', path]);
  const result = await run(['commands', 'retry', '--operation', prepared.operationId]);
  assert.equal(result.source, 'server');
  assert.equal(
    (await run(['commands', 'inspect', '--operation', prepared.operationId])).state,
    'confirmed',
  );
  assert.ok(!stdout.includes('gta1.'));
});

test('the chapter example uses a published image and keeps the source with the illustration', () => {
  const { exampleData, instruction } = commandHelp({ kind: 'memory.page.create' }).guidance;
  assert.ok(exampleData.parentId && Number.isInteger(exampleData.order));
  const [paragraph, image] = exampleData.blocks;
  assert.equal(paragraph.kind, 'markdown');
  assert.notEqual(image.id, paragraph.id);
  assert.deepEqual(Object.keys(image).sort(), ['alt', 'assetId', 'caption', 'id', 'kind', 'text']);
  assert.equal(image.kind, 'image');
  assert.equal(image.text, '');
  assert.ok(image.assetId && image.alt && image.caption !== image.alt);
  assert.match(image.caption, /map.*rev/i);
  assert.match(instruction, /tasker_memory_view_image/);
  assert.match(instruction, /reuse/i);
});

test('the documented page lookup verifies an uploaded image and compares it without a second write', async (t) => {
  const docs = await readFile(new URL('../docs/CLI.md', import.meta.url), 'utf8');
  const lookup = docs.match(
    /^geniustasker (resources list --scope memory:ID --collection pages --id PAGE_ID) /m,
  );
  assert.ok(lookup, 'document the complete CLI lookup by page ID');
  const scope = 'memory:studio';
  const pageId = 'arrival';
  const bytes = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvA8ACAAdQjmb3pv+BiOh/AAA=', 'base64');
  const { exampleData } = commandHelp({ kind: 'memory.page.create' }).guidance;
  const image = exampleData.blocks[1];
  const writes = [];
  let asset, chapter;
  const f = await fixture(t, async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    const query = Object.fromEntries(searchParams);
    if (options.method !== 'GET') {
      writes.push(options.method);
    }
    if (pathname.endsWith('/media/sessions')) {
      const { id, fileName, size, sha256 } = JSON.parse(options.body);
      asset = { id, fileName, size, sha256, ownerId: 'publisher' };
      return Response.json({ ...asset, state: 'pending', published: false });
    }
    if (pathname.endsWith('/media/content')) {
      assert.deepEqual(Buffer.from(options.body), bytes);
      return Response.json({});
    }
    if (pathname.endsWith('/media/actions')) {
      assert.equal(JSON.parse(options.body).action, 'publish');
      return Response.json({ ...asset, state: 'stored', published: true });
    }
    if (pathname.endsWith('/commands')) {
      const request = JSON.parse(options.body);
      assert.equal(request.kind, 'memory.page.create');
      assert.equal(request.data.blocks[1].assetId, asset.id);
      chapter = { id: request.id, revision: '7', data: request.data };
      return Response.json({
        ...receipt(request),
        items: [
          { id: chapter.id, revision: chapter.revision, collection: 'pages', deleted: false },
        ],
        affectedCollections: ['pages'],
      });
    }
    assert.equal(query.scope, scope);
    if (pathname.endsWith('/memory/image')) {
      assert.deepEqual(query, { scope, pageId, blockId: image.id, revision: '7' });
      const selection = {
        ...query,
        assetId: asset.id,
        assetRevision: '2',
        originalBytes: bytes.length,
        originalContentType: 'image/webp',
      };
      return new Response(bytes, {
        headers: {
          'Content-Type': 'image/webp',
          'X-Genius-Image-Version': JSON.stringify(selection),
        },
      });
    }
    assert.ok(pathname.endsWith('/resources'));
    const { collection, id } = query;
    if (collection === 'pages') {
      assert.equal(id, pageId);
      return Response.json({ scope, collection, items: [chapter] });
    }
    assert.deepEqual(query, { scope, collection: 'assets', id: asset.id });
    return Response.json({
      scope,
      collection,
      items: [{ id, revision: '2', data: { sha256: asset.sha256, sizeBytes: bytes.length } }],
    });
  });
  const run = async (...args) => {
    let output = '';
    const code = await main([...args, '--origin', origin, '--allow-local', '--json'], {
      directory: f.directory,
      fetchImpl: f.transport.fetch,
      stdout: {
        write: (text) => {
          output += text;
        },
      },
      stderr: { write: (text) => assert.fail(text) },
    });
    assert.equal(code, 0);
    return JSON.parse(output).data;
  };
  const file = join(f.directory, 'map.webp');
  const localFile = ['--scope', scope, '--file', file];
  await writeFile(file, bytes);
  const prepared = await run(
    'media',
    'prepare',
    ...localFile,
    '--epoch',
    'studio',
    '--content-type',
    'image/webp',
  );
  const uploaded = await run('media', 'upload', '--operation', prepared.operationId);
  assert.equal(uploaded.published, true);
  image.assetId = uploaded.assetId;
  const journal = new CommandJournal(f.client);
  const create = await journal.prepare({
    scope,
    epoch: 'studio',
    id: pageId,
    expectedRevision: null,
    kind: 'memory.page.create',
    data: exampleData,
  });
  assert.equal((await journal.retry(create.operationId)).source, 'server');
  assert.equal((await journal.retry(create.operationId)).source, 'local_receipt');
  const page = await run(
    ...lookup[1].replace('memory:ID', scope).replace('PAGE_ID', pageId).split(' '),
  );
  const [saved] = page.items;
  assert.deepEqual(saved.data, exampleData);
  const block = saved.data.blocks.find((item) => item.kind === 'image');
  const selection = ['--scope', scope, '--page', saved.id, '--block', block.id];
  const preview = await run(
    'memory',
    'view-image',
    ...selection,
    '--revision',
    saved.revision,
    '--file',
    join(f.directory, 'preview.webp'),
  );
  assert.equal(preview.assetId, uploaded.assetId);
  assert.equal(preview.revision, saved.revision);
  assert.deepEqual(await readFile(preview.file), bytes);
  const compared = await run('media', 'compare', ...localFile, '--id', block.assetId);
  assert.equal(compared.identical, true);
  assert.equal(compared.assetId, uploaded.assetId);
  await writeFile(file, Buffer.concat([bytes, Buffer.of(0)]));
  assert.equal(
    (await run('media', 'compare', ...localFile, '--id', block.assetId)).identical,
    false,
  );
  assert.deepEqual(writes, ['POST', 'PUT', 'POST', 'POST']);
});

test('knowledge fields permit page restrictions and images without membership escalation', () => {
  const base = {
    ...draft(),
    scope: 'memory:knowledge',
    epoch: 'knowledge',
    operationId: randomUUID(),
    issuedAt: Date.now(),
  };
  for (const [kind, data] of [
    [
      'memory.page.create',
      {
        title: 'Companion',
        blocks: [{ id: 'one', kind: 'image', assetId: randomUUID(), text: '' }],
      },
    ],
    ['memory.page.create', { title: 'Plan', visibility: 'restricted', readRoles: ['finance'] }],
    ['memory.update', { contentRoles: [{ id: 'finance', name: 'Finance' }] }],
  ]) {
    assert.deepEqual(
      validateCommand({
        ...base,
        kind,
        data,
        ...(kind === 'memory.update' ? { id: 'knowledge', expectedRevision: '1' } : {}),
      }).data,
      data,
    );
  }
  assert.throws(() =>
    validateCommand({
      ...base,
      kind: 'memory.page.create',
      data: { title: 'Plan', roles: ['MEMORY.ADMIN'] },
    }),
  );
});
