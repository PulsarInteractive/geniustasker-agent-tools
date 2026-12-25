import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { AgentClient } from '../src/client.mjs';
import { ORIGINS, Transport } from '../src/transport.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { validateCollaborationInput, validateCollaborationResult } from '../src/collaboration.mjs';

const target = {
  peerId: 'alice',
  commandId: '00000000-0000-4000-8000-000000000001',
  attachmentId: '00000000-0000-4000-8000-000000000002',
  issuedAt: 1780000000000,
  epoch: 'friendship',
  generation: 3,
};
const fileName = 'Résumé, 2.txt',
  contentType = 'text/plain';
const content = 'Meeting at 14:30. Équipe\n';
const ready = {
  peerId: target.peerId,
  attachmentId: target.attachmentId,
  commandId: target.commandId,
  state: 'ready',
};

async function fixture(t) {
  const calls = [];
  const base = await mkdtemp(join(tmpdir(), 'tasker-selected-'));
  t.after(() => rm(base, { recursive: true }));
  const file = join(base, fileName);
  await writeFile(file, content);
  const responses = [
    target,
    ready,
    { peerId: target.peerId, messageId: target.commandId, state: 'sent' },
  ];
  const transport = new Transport(ORIGINS.development, {
    fetchImpl: async (url, init) => {
      assert.equal(url.origin, ORIGINS.development);
      assert.equal(init.redirect, 'error');
      calls.push({ url, init });
      const reply = responses.shift();
      return reply instanceof Response ? reply : Response.json(reply);
    },
  });
  const agent = new AgentClient(transport);
  agent.accessToken = async () => 'synthetic';
  const client = await connectLocalMcp(t, agent);
  const call = async (name, input) => {
    const result = await client.callTool({ name, arguments: input });
    assert.ok(!JSON.stringify(result).includes(base), 'no absolute path in responses');
    assert.ok(!JSON.stringify(result).includes('synthetic'));
    return result;
  };
  const prepare = () =>
    call('tasker_message_prepare_file', { peerId: target.peerId, file, contentType });
  return { file, base, transport, calls, responses, client, call, prepare };
}

test('stdio stages the exact reviewed bytes with no implicit send and no path or digest in the URL', async (t) => {
  const { file, calls, client, call, prepare } = await fixture(t);
  const { tools } = await client.listTools();
  for (const name of ['tasker_message_prepare_file', 'tasker_message_upload_file']) {
    const tool = tools.find((item) => item.name === name);
    assert.equal(tool.annotations.readOnlyHint, name.includes('prepare'));
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  const result = await prepare();
  assert.ok(!result.isError, JSON.stringify(result));
  const proof = result.structuredContent.data;
  assert.deepEqual(proof, {
    target,
    fileName,
    contentType,
    size: Buffer.byteLength(content),
    sha256: createHash('sha256').update(content).digest('hex'),
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.pathname, '/api/agents/v1/messages/prepare');
  assert.equal(calls[0].url.searchParams.get('withFile'), 'true');
  assert.equal(calls[0].url.searchParams.get('peerId'), target.peerId);
  const staged = await call('tasker_message_upload_file', { file, ...proof });
  assert.ok(!staged.isError, JSON.stringify(staged));
  assert.deepEqual(staged.structuredContent.data, { target, state: 'ready' });
  assert.equal(calls.length, 2);
  const { url, init } = calls[1];
  assert.equal(url.pathname, '/api/agents/v1/messages/files');
  assert.deepEqual(
    Object.fromEntries(url.searchParams),
    Object.fromEntries(Object.entries(target).map(([k, v]) => [k, String(v)])),
  );
  const headers = new Headers(init.headers);
  assert.equal(headers.get('content-type'), 'application/octet-stream');
  assert.equal(decodeURIComponent(headers.get('x-file-name')), fileName);
  assert.equal(headers.get('x-file-type'), contentType);
  assert.equal(headers.get('x-file-size'), String(Buffer.byteLength(content)));
  assert.equal(headers.get('x-file-sha256'), proof.sha256);
  assert.deepEqual(init.body, Buffer.from(content));
  const input = { ...staged.structuredContent.data.target, text: 'Here is the plan.' };
  const sent = await call('tasker_send_message', input);
  assert.ok(!sent.isError);
  assert.equal(calls[2].url.pathname, '/api/agents/v1/messages/send');
  assert.deepEqual(JSON.parse(calls[2].init.body), input);
});

test('an attachment storage refusal keeps the verified remedy and sends nothing', async (t) => {
  const { file, calls, responses, call, prepare } = await fixture(t);
  const proof = (await prepare()).structuredContent.data;
  for (const remedy of ['review_starter_storage', 'review_usage']) {
    responses[0] = Response.json(
      {
        error: {
          code: 'quota_exceeded',
          quota: 'media_storage',
          remediation: remedy,
          execution: 'not_started',
          ownerId: 'private-id',
          used: 300,
          limit: 400,
          plan: 'Free',
        },
      },
      { status: 409 },
    );
    const result = await call('tasker_message_upload_file', { file, ...proof });
    assert.equal(result.isError, true);
    const error = result.structuredContent.error;
    assert.equal(error.code, 'quota_exceeded');
    assert.equal(error.remediation, remedy);
    assert.equal(error.quota, 'media_storage');
    assert.equal(error.execution, 'not_started');
    for (const key of ['ownerId', 'used', 'limit', 'plan']) {
      assert.equal(error[key], undefined);
    }
  }
  assert.equal(calls.length, 3);
  assert.ok(calls.slice(1).every(({ url }) => url.pathname.endsWith('/messages/files')));
});

test('a replaced original, invalid name and symlink cannot be uploaded', async (t) => {
  const { file, base, calls, call, prepare } = await fixture(t);
  const proof = (await prepare()).structuredContent.data;
  await writeFile(file, content.replace('14:30', '16:00'));
  const replaced = await call('tasker_message_upload_file', { file, ...proof });
  assert.equal(replaced.structuredContent.error.code, 'file_changed');
  assert.equal(calls.length, 1);
  const invalid = await call('tasker_message_prepare_file', {
    peerId: target.peerId,
    file,
    contentType: 'application/pdf',
  });
  assert.equal(invalid.isError, true);
  assert.equal(calls.length, 1);
  const alias = join(base, 'also.txt');
  await symlink(file, alias);
  const result = await call('tasker_message_upload_file', {
    file: alias,
    ...proof,
    fileName: 'also.txt',
  });
  assert.equal(result.isError, true);
  assert.equal(calls.length, 1);
});

test('a mismatched receipt never permits sending and binary metadata cannot move to another endpoint', async (t) => {
  const { file, calls, transport, responses, call, prepare } = await fixture(t);
  const proof = (await prepare()).structuredContent.data;
  for (const path of [
    '/api/agents/v1/media/content',
    '/api/agents/v1/messages/send',
    '/api/agents/v1/messages/files',
  ]) {
    await assert.rejects(
      transport.request(path, {
        method: 'POST',
        query: { ...target, peerId: 'other' },
        bytes: Buffer.from(content),
        messageFile: proof,
      }),
      { code: 'invalid_arguments' },
    );
  }
  responses[0] = { ...ready, peerId: 'other' };
  const bad = await call('tasker_message_upload_file', { file, ...proof });
  assert.equal(bad.isError, true);
  assert.equal(bad.structuredContent.error.execution, 'unknown');
  assert.equal(calls.length, 2);
});

test('a private message must include reviewed text or exactly one prepared attachment', () => {
  const textTarget = { ...target };
  delete textTarget.attachmentId;
  assert.deepEqual(validateCollaborationInput('tasker_send_message', target), target);
  for (const bad of [
    textTarget,
    { ...target, text: '' },
    { ...target, text: '   ' },
    { ...target, fileName },
    { ...target, attachmentId: 'arbitrary' },
    { ...target, body: content },
  ]) {
    assert.throws(() => validateCollaborationInput('tasker_send_message', bad), {
      code: 'invalid_arguments',
    });
  }
  assert.throws(
    () => validateCollaborationResult('tasker_prepare_message', { peerId: 'alice' }, target),
    { code: 'invalid_response' },
  );
  assert.throws(
    () =>
      validateCollaborationResult(
        'tasker_prepare_message',
        { peerId: 'alice', withFile: true },
        textTarget,
      ),
    { code: 'invalid_response' },
  );
});
