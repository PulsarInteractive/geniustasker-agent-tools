import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { main, help } from '../src/cli.mjs';
import { mediaAction, downloadMedia, MediaJournal } from '../src/media.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { readProjectFiles } from '../src/project-files.mjs';
import { fixture } from './helpers.mjs';

const scope = 'project:atelier';
const ownerId = 'owner';
const content = '/api/agents/v1/media/content';
const target = '/api/agents/v1/project/files/target';

test('stdio prepares, publishes, recovers, previews and saves one local project file', async (t) => {
  const f = await fixture(t, () => assert.fail('The parent never calls a network endpoint'));
  const file = join(f.directory, 'plan.webp');
  const destination = join(f.directory, 'copie.webp');
  const bytes = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvA8ACAAdQjmb3pv+BiOh/AAA=', 'base64');
  await writeFile(file, bytes);
  const client = new Client({ name: 'project-transfer', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./fixtures/project-transfer.mjs', import.meta.url)), f.directory],
    stderr: 'pipe',
  });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(
    tools.some((tool) => tool.name.endsWith('_host_file')),
    false,
  );
  const local = tools.find((tool) => tool.name === 'tasker_media_prepare');
  assert.equal(local.inputSchema.properties.file.type, 'string');
  assert.equal(Object.hasOwn(local.inputSchema.properties, 'download_url'), false);
  const call = async (name, args) => {
    const reply = await client.callTool({ name, arguments: args });
    assert.notEqual(reply.isError, true, JSON.stringify(reply.content));
    return reply.structuredContent.data;
  };
  const prepared = await call('tasker_media_prepare', {
    scope,
    file,
    epoch: 'edition',
    // The advertised local input allows a selected file without a MIME hint.
  });
  const operation = { operationId: prepared.operationId };
  assert.equal(prepared.ownerId, ownerId);
  const published = await call('tasker_media_upload', operation);
  assert.equal(published.published, true);
  assert.equal(published.assetId, prepared.operationId);
  assert.deepEqual(await call('tasker_media_upload', operation), published);
  const id = published.assetId;
  const page = await call('tasker_project_files', { scope, id });
  assert.deepEqual(page.items, [
    { id, fileName: 'plan.webp', contentType: 'image/webp', sizeBytes: bytes.length },
  ]);
  const preview = await call('tasker_project_view_image', {
    scope,
    ownerId: page.ownerId,
    assetId: id,
  });
  assert.equal(preview.assetId, id);
  const saved = await call('tasker_media_download', {
    scope,
    ownerId: page.ownerId,
    source: 'project',
    id,
    file: destination,
  });
  assert.equal(saved.sha256, prepared.sha256);
  assert.deepEqual(await readFile(destination), bytes);
});

test('one standalone project upload retains its source, epoch and asset ID on retry', async (t) => {
  const calls = [];
  let published = false;
  const f = await fixture(t, async (url, init) => {
    const body = init.method === 'PUT' || init.method === 'GET' ? null : JSON.parse(init.body);
    calls.push({
      path: url.pathname,
      method: init.method,
      query: Object.fromEntries(url.searchParams),
      body,
    });
    if (url.pathname === target) {
      return Response.json({ scope, ownerId, epoch: 'edition' });
    }
    if (init.method === 'PUT') {
      return new Response(null, { status: 204 });
    }
    if (body.action === 'publish') {
      published = true;
    }
    return Response.json({
      id: body.id,
      ownerId,
      size: 6,
      fileName: 'places.txt',
      state: published ? 'stored' : 'pending',
      published,
    });
  });
  const file = join(f.directory, 'places.txt');
  await writeFile(file, 'Lyon 6');
  const journal = new MediaJournal(f.client);
  const input = { file, scope, epoch: 'edition', contentType: 'text/plain' };
  await assert.rejects(journal.prepare({ ...input, purpose: 'pageCover' }), {
    code: 'invalid_arguments',
  });
  await assert.rejects(journal.prepare({ ...input, contentType: 'application/zip' }), {
    code: 'invalid_arguments',
  });
  await assert.rejects(journal.prepare({ ...input, contentType: 'image/png' }), {
    code: 'invalid_arguments',
  });
  const { operationId: id } = await journal.prepare(input);
  assert.deepEqual(calls.splice(0), [
    { path: target, method: 'GET', query: { scope }, body: null },
  ]);
  assert.equal((await journal.upload(id)).assetId, id);
  assert.equal((await journal.upload(id)).assetId, id);
  assert.deepEqual(calls[0], { path: target, method: 'GET', query: { scope }, body: null });
  assert.equal(calls[1].path, '/api/agents/v1/media/sessions');
  assert.equal(calls[1].body.kind, 'project');
  assert.equal(calls[1].body.expectedEpoch, 'edition');
  assert.equal(Object.hasOwn(calls[1].body, 'purpose'), false);
  assert.deepEqual(calls[2].query, { scope, ownerId, id });
  assert.deepEqual(calls[3].body, { scope, ownerId, id, action: 'publish' });
  assert.deepEqual(calls[4], calls[0]);
  assert.deepEqual(calls[5], calls[1]);
  await assert.rejects(mediaAction(f.client, { scope, ownerId, id, action: 'remove' }), {
    code: 'invalid_arguments',
  });
  assert.equal(calls.length, 6);
});

test('a project transfer stops before sending bytes on denied, changed or inconsistent targets', async (t) => {
  const calls = [];
  const responses = [
    Response.json({ scope, ownerId, epoch: 'edition' }),
    Response.json({ error: { code: 'agent_permission_denied' } }, { status: 403 }),
    Response.json({ scope, ownerId, epoch: 'changed' }),
    Response.json({ scope, ownerId: 'new-owner', epoch: 'edition' }),
    Response.json({ scope: 'project:another', ownerId, epoch: 'edition' }),
    Response.json({ scope, ownerId, epoch: 'edition' }),
  ];
  const f = await fixture(t, async (url, init) => {
    calls.push([url.pathname, init.method]);
    if (url.pathname === target) {
      return responses.shift();
    }
    const input = JSON.parse(init.body);
    return Response.json({ id: input.id, ownerId: 'another', size: input.size, published: false });
  });
  const file = join(f.directory, 'places.txt');
  await writeFile(file, 'Lyon 6');
  const journal = new MediaJournal(f.client);
  const { operationId } = await journal.prepare({
    file,
    scope,
    epoch: 'edition',
    contentType: 'text/plain',
  });
  for (const code of [
    'agent_permission_denied',
    'media_context_changed',
    'media_context_changed',
    'invalid_response',
    'invalid_response',
  ]) {
    await assert.rejects(journal.upload(operationId), { code });
  }
  assert.deepEqual(calls, [
    ...Array(6).fill([target, 'GET']),
    ['/api/agents/v1/media/sessions', 'POST'],
  ]);
});

test('project inventory, image preview and original stay on the selected standalone file', async (t) => {
  assert.deepEqual(help().commands['projects files'].options, ['scope', 'id', 'after']);
  assert.match(help().commands['media download'].summary, /--task-id.*--source project.*--owner/);
  const id = randomUUID();
  const bytes = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvA8ACAAdQjmb3pv+BiOh/AAA=', 'base64');
  const calls = [];
  const f = await fixture(t, async (url) => {
    calls.push([url.pathname, Object.fromEntries(url.searchParams)]);
    if (url.pathname.endsWith('/project/files')) {
      const items = url.searchParams.has('after')
        ? [{ id, fileName: 'plan.webp', contentType: 'image/webp', sizeBytes: bytes.length }]
        : [];
      return Response.json({
        scope,
        ownerId,
        epoch: 'edition',
        items,
        next: items.length ? null : 'more',
      });
    }
    return new Response(bytes, { headers: { 'Content-Type': 'image/webp' } });
  });
  const client = await connectLocalMcp(t, f.client);
  const page = async (args) =>
    (await client.callTool({ name: 'tasker_project_files', arguments: args })).structuredContent
      .data;
  const first = await page({ scope });
  const next = await page({ scope, after: first.next });
  assert.equal(next.items[0].id, id);
  const image = await client.callTool({
    name: 'tasker_project_view_image',
    arguments: { scope, ownerId: next.ownerId, assetId: id },
  });
  assert.equal(image.content[0].type, 'image');
  assert.equal(image.content[0].mimeType, 'image/webp');
  assert.equal(image.content[0].data, bytes.toString('base64'));
  assert.equal(image.structuredContent.data.assetId, id);
  const selected = { scope, ownerId, id, source: 'project' };
  const file = join(f.directory, 'plan.webp');
  await downloadMedia(f.client, { ...selected, file });
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(calls, [
    ['/api/agents/v1/project/files', { scope }],
    ['/api/agents/v1/project/files', { scope, after: 'more' }],
    [content, { ...selected, view: 'preview' }],
    [content, selected],
  ]);
  for (const change of [{ taskId: 'ticket' }, { ownerId: undefined }, { source: undefined }]) {
    await assert.rejects(downloadMedia(f.client, { ...selected, ...change, file }), {
      code: 'invalid_arguments',
    });
  }
  assert.equal(calls.length, 4);
});

test('a project file lookup keeps its exact selection and a stale page requires a fresh list', async (t) => {
  const id = randomUUID();
  const calls = [];
  const f = await fixture(t, async (url) => {
    calls.push(Object.fromEntries(url.searchParams));
    if (url.searchParams.has('after')) {
      return Response.json({ error: { code: 'project_files_reset_required' } }, { status: 409 });
    }
    return Response.json({ scope, ownerId, epoch: 'edition', items: [], next: null });
  });
  assert.deepEqual((await readProjectFiles(f.client, { scope, id })).items, []);
  await assert.rejects(readProjectFiles(f.client, { scope, id, after: 'old' }), {
    code: 'invalid_arguments',
  });
  await assert.rejects(readProjectFiles(f.client, { scope, after: 'old' }), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.code, 'project_files_reset_required');
    assert.match(error.remediation, /Discard earlier pages/);
    return true;
  });
  assert.deepEqual(calls, [
    { scope, id },
    { scope, after: 'old' },
  ]);
});

test('CLI streams only the chosen ticket original and never overwrites an existing destination', async (t) => {
  const id = randomUUID();
  const calls = [];
  const f = await fixture(t, async (url) => {
    calls.push([url.pathname, Object.fromEntries(url.searchParams)]);
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(Buffer.from('Lyon'));
          controller.enqueue(Buffer.from(' 6'));
          controller.close();
        },
      }),
      { headers: { 'content-length': '6' } },
    );
  });
  const file = join(f.directory, 'ticket.txt');
  let stdout = '';
  let stderr = '';
  const rc = await main(
    [
      'media',
      'download',
      '--scope',
      scope,
      '--task-id',
      'lyon',
      '--id',
      id,
      '--file',
      file,
      '--origin',
      f.transport.origin,
      '--allow-local',
      '--json',
    ],
    {
      directory: f.directory,
      fetchImpl: f.transport.fetch,
      stdout: { write: (s) => (stdout += s) },
      stderr: { write: (s) => (stderr += s) },
    },
  );
  assert.equal(rc, 0, stderr);
  assert.equal(JSON.parse(stdout).data.size, 6);
  assert.deepEqual(calls, [[content, { scope, taskId: 'lyon', id }]]);
  await writeFile(file, 'Keep this file');
  await assert.rejects(downloadMedia(f.client, { scope, taskId: 'lyon', id, file }), {
    code: 'EEXIST',
  });
  assert.equal(await readFile(file, 'utf8'), 'Keep this file');
  assert.equal(
    (await readdir(f.directory)).some((name) => name.endsWith('.partial')),
    false,
  );
});

test('incomplete or refused ticket transfers leave no partial file', async (t) => {
  const responses = [
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(Buffer.from('started'));
        },
        pull(controller) {
          controller.error(new Error('Transfer interrupted'));
        },
      }),
    ),
    new Response('cut', { headers: { 'content-length': '9' } }),
    new Response('large', { headers: { 'content-length': '200000001' } }),
    Response.json({ error: { code: 'agent_permission_denied' } }, { status: 403 }),
  ];
  const f = await fixture(t, async () => responses.shift());
  const files = await readdir(f.directory);
  const selection = { scope, taskId: 'lyon', id: randomUUID(), file: join(f.directory, 'copy') };
  for (const code of [
    'network_unavailable',
    'invalid_response',
    'invalid_response',
    'agent_permission_denied',
  ]) {
    await assert.rejects(downloadMedia(f.client, selection), { code });
    assert.deepEqual(await readdir(f.directory), files);
  }
});
