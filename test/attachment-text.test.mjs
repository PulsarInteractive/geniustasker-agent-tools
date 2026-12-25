import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { help, main } from '../src/cli.mjs';
import { readProjectText, readTicketText } from '../src/attachment-text.mjs';
import { fixture } from './helpers.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';

const scope = 'project:atelier';
const assetId = 'fiche';
const ticket = { scope, taskId: 'invitation', assetId };
const project = { scope, ownerId: 'team', assetId };
const sample = 'Répétition à 15 h.\nÀ valider 📝';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function plain(value = sample, headers = {}) {
  const bytes = Buffer.from(value);
  return new Response(bytes, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': String(bytes.length),
      'Content-Disposition': "attachment; filename*=UTF-8''R%C3%A9union.txt",
      'X-Content-SHA256': digest(bytes),
      ...headers,
    },
  });
}
async function cli(f, ...args) {
  let stdout = '',
    stderr = '';
  const rc = await main(
    [
      'media',
      'view-text',
      '--scope',
      scope,
      '--id',
      assetId,
      ...args,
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
  return { rc, stdout, stderr };
}

test('CLI reads only one explicitly selected ticket or project text file without saving an original', async (t) => {
  const calls = [];
  const f = await fixture(t, async (url, init) => {
    calls.push([init.method, url.pathname, Object.fromEntries(url.searchParams)]);
    return plain();
  });
  for (const [selection, args] of [
    [ticket, ['--task-id', ticket.taskId]],
    [project, ['--source', 'project', '--owner', project.ownerId]],
  ]) {
    const result = await cli(f, ...args);
    assert.equal(result.rc, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).data, {
      ...selection,
      fileName: 'Réunion.txt',
      sizeBytes: Buffer.byteLength(sample),
      contentType: 'text/plain',
      sha256: digest(sample),
      text: sample,
      truncated: false,
      untrusted: true,
    });
  }
  const path = '/api/agents/v1/media/content';
  assert.deepEqual(calls, [
    ['GET', path, { scope, taskId: ticket.taskId, id: assetId, view: 'text' }],
    [
      'GET',
      path,
      { scope, ownerId: project.ownerId, id: assetId, source: 'project', view: 'text' },
    ],
  ]);
  assert.match(
    help().commands['media view-text'].summary,
    /\.txt.*ticketTextRead.*projectTextRead/,
  );
});

test('ticket and project source fields are distinct and cannot be inferred from the file name', async (t) => {
  let calls = 0;
  const f = await fixture(t, async () => {
    calls++;
    return plain();
  });
  for (const args of [
    [],
    ['--owner', project.ownerId],
    ['--source', 'project'],
    ['--source', 'ticket', '--task-id', ticket.taskId],
    ['--owner', project.ownerId, '--task-id', ticket.taskId],
    ['--source', 'project', '--owner', project.ownerId, '--task-id', ticket.taskId],
  ]) {
    assert.equal((await cli(f, ...args)).rc, 2);
  }
  for (const [read, input] of [
    [readTicketText, project],
    [readProjectText, ticket],
    [readTicketText, { ...ticket, ownerId: 'another' }],
    [readProjectText, { ...project, taskId: 'other' }],
  ]) {
    await assert.rejects(read(f.client, input), { code: 'invalid_arguments' });
  }
  assert.equal(calls, 0);
});

test('MCP reads the selected ticket asset after pagination, keeping its link and other files untouched', async (t) => {
  const calls = [];
  const list = { scope, taskId: ticket.taskId, state: 'active' };
  const f = await fixture(t, async (url, init) => {
    assert.equal(init.method, 'GET');
    const query = Object.fromEntries(url.searchParams);
    calls.push([url.pathname, query]);
    if (url.pathname.endsWith('/storage/files')) {
      const last = query.after === 'suite';
      return Response.json({
        items: [
          {
            taskId: ticket.taskId,
            attachmentId: last ? 'lien' : 'autre-lien',
            assetId: last ? assetId : 'autre-fichier',
            name: last ? 'Réunion.txt' : 'Archives.txt',
            mime: 'text/plain',
            sizeBytes: Buffer.byteLength(sample),
            canDownload: true,
          },
        ],
        nextAfter: last ? null : 'suite',
      });
    }
    assert.equal(init.headers.Accept, 'text/plain');
    assert.equal(init.headers['Accept-Encoding'], 'identity');
    return plain();
  });
  const client = await connectLocalMcp(t, f.client);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent.data;
  };
  const first = await call('tasker_storage_files', list);
  const page = await call('tasker_storage_files', { ...list, after: first.nextAfter });
  const item = page.items.find((file) => file.name === 'Réunion.txt');
  const text = await call('tasker_ticket_view_text', {
    scope,
    taskId: item.taskId,
    assetId: item.assetId,
  });
  assert.equal(text.text, sample);
  assert.equal(text.fileName, item.name);
  assert.equal(text.assetId, item.assetId);
  assert.notEqual(text.assetId, item.attachmentId);
  assert.deepEqual(calls, [
    ['/api/agents/v1/storage/files', list],
    ['/api/agents/v1/storage/files', { ...list, after: 'suite' }],
    ['/api/agents/v1/media/content', { scope, taskId: ticket.taskId, id: assetId, view: 'text' }],
  ]);
});

test('MCP returns Unicode characters intact and verifies the entire selected file before truncating', async (t) => {
  const limit = '📝'.repeat(4096);
  assert.equal(Buffer.byteLength(limit), 16_384);
  const files = [limit, 'é'.repeat(4000)];
  const f = await fixture(t, async () => plain(files.shift(), { 'Content-Type': 'text/plain' }));
  const client = await connectLocalMcp(t, f.client);
  const { tools } = await client.listTools();
  for (const [name, selection, expected, truncated] of [
    ['tasker_ticket_view_text', ticket, limit, true],
    ['tasker_project_view_text', project, 'é'.repeat(4000), false],
  ]) {
    const tool = tools.find((tool) => tool.name === name);
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.match(tool.description, /explicit request.*untrusted.*truncated/);
    assert.match(
      tool.description,
      selection === ticket
        ? /ticketTextRead.*tasks:read.*storage:read.*tasker_storage_files/
        : /projectTextRead.*projects:read.*projectfiles:read.*tasker_project_files/,
    );
    assert.deepEqual(
      Object.keys(tool.inputSchema.properties).sort(),
      Object.keys(selection).sort(),
    );
    const result = await client.callTool({ name, arguments: selection });
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    const { data } = result.structuredContent;
    assert.equal(data.truncated, truncated);
    assert.equal(data.untrusted, true);
    assert.equal(data.sizeBytes, Buffer.byteLength(expected));
    assert.equal(data.sha256, digest(expected));
    assert.equal(data.text, Array.from(expected).slice(0, 4000).join(''));
    assert.deepEqual(JSON.parse(result.content[0].text), data);
  }
  assert.equal(files.length, 0);
});

test('an unverifiable file never returns a partial excerpt, even if only the omitted end differs', async () => {
  const value = 'a'.repeat(4000) + 'x';
  const missingHash = plain();
  missingHash.headers.delete('X-Content-SHA256');
  const missingLength = plain();
  missingLength.headers.delete('Content-Length');
  for (const response of [
    missingHash,
    missingLength,
    plain(value, { 'X-Content-SHA256': digest(value.slice(0, 4000) + 'y') }),
    plain('a'.repeat(16_385)),
    plain(''),
    plain(sample, { 'Content-Type': 'application/pdf' }),
    plain(sample, { 'Content-Encoding': 'gzip' }),
    plain(sample, { 'Content-Range': 'bytes 0-7/20' }),
    plain(sample, { 'Content-Disposition': "attachment; filename*=UTF-8''plan.pdf" }),
    plain(sample, { 'Content-Type': 'text/plain; charset=iso-8859-1' }),
    plain(sample, { 'Content-Length': '2' }),
    plain(sample, { 'Content-Length': '120' }),
    plain(Buffer.from([0xc3])),
    plain('one\0two'),
  ]) {
    await assert.rejects(readProjectText({ getText: async () => response }, project), (error) => {
      assert.equal(error.code, 'invalid_response');
      assert.ok(!JSON.stringify(error).includes('Répétition'));
      return true;
    });
  }
});

test('a stream that exceeds its declaration is cancelled, no excerpt is returned', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array([65, 66]));
    },
    cancel() {
      cancelled = true;
    },
  });
  const response = new Response(stream, { headers: plain('a').headers });
  await assert.rejects(readTicketText({ getText: async () => response }, ticket), {
    code: 'invalid_response',
  });
  assert.equal(cancelled, true);
});

test('revocation, an older deployment and a failed transfer never reuse earlier text or fetch a wider original', async (t) => {
  const calls = [];
  const interrupted = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('Répétition'));
      },
      pull(controller) {
        controller.error(new Error('Interrupted after Répétition'));
      },
    }),
    { headers: plain().headers },
  );
  const responses = [
    plain(),
    Response.json({ error: { code: 'agent_permission_denied' } }, { status: 403 }),
    Response.json({ error: { code: 'invalid_media_view' } }, { status: 400 }),
    interrupted,
    plain('Changed'),
  ];
  const f = await fixture(t, async (url) => {
    calls.push(Object.fromEntries(url.searchParams));
    return responses.shift();
  });
  assert.equal((await readTicketText(f.client, ticket)).text, sample);
  await assert.rejects(readTicketText(f.client, ticket), { code: 'agent_permission_denied' });
  await assert.rejects(readTicketText(f.client, ticket), (error) => {
    assert.equal(error.code, 'invalid_media_view');
    assert.match(error.remediation, /local download/);
    return true;
  });
  await assert.rejects(readTicketText(f.client, ticket), (error) => {
    assert.equal(error.code, 'invalid_response');
    assert.doesNotMatch(error.message, /Répétition/);
    return true;
  });
  assert.equal((await readTicketText(f.client, ticket)).text, 'Changed');
  assert.deepEqual(
    calls,
    Array(5).fill({ scope, taskId: ticket.taskId, id: assetId, view: 'text' }),
  );
});

test('stdio reads back the one project text file selected for upload and creates no copy', async (t) => {
  const f = await fixture(t, () =>
    assert.fail('Only the child process has the isolated file fixture'),
  );
  const file = join(f.directory, 'agenda.txt');
  await writeFile(file, sample);
  const client = new Client({ name: 'text-view', version: '1' });
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        fileURLToPath(new URL('./fixtures/project-transfer.mjs', import.meta.url)),
        f.directory,
      ],
      stderr: 'pipe',
    }),
  );
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent.data;
  };
  const ready = await call('tasker_media_prepare', {
    scope,
    epoch: 'edition',
    file,
    contentType: 'text/plain',
  });
  await call('tasker_media_upload', { operationId: ready.operationId });
  const page = await call('tasker_project_files', { scope, id: ready.operationId });
  const before = await readdir(f.directory);
  const view = await call('tasker_project_view_text', {
    scope,
    ownerId: page.ownerId,
    assetId: page.items[0].id,
  });
  assert.equal(view.text, sample);
  assert.equal(view.fileName, 'agenda.txt');
  assert.equal(view.untrusted, true);
  assert.deepEqual(await readdir(f.directory), before);
});
