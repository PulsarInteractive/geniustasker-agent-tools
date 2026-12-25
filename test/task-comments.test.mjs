import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { main } from '../src/cli.mjs';
import { AgentError } from '../src/errors.mjs';
import { readResources } from '../src/resources.mjs';
import { fixture } from './helpers.mjs';

const scope = 'project:atelier';
const thread = { scope, collection: 'comments', taskId: 'lyon' };

test('CLI follows an empty comment page with the same task and snapshot', async (t) => {
  const calls = [];
  const f = await fixture(t, async (url) => {
    const query = Object.fromEntries(url.searchParams);
    calls.push(query);
    return Response.json({
      scope,
      collection: 'comments',
      epoch: 'edition',
      checkpoint: '6',
      items: query.after ? [{ id: 'comment-1', revision: '4', data: { task: 'lyon' } }] : [],
      nextAfter: query.after ? null : 'next',
      changeCursor: null,
    });
  });
  const page = async (...extra) => {
    let stdout = '';
    let stderr = '';
    const status = await main(
      [
        'resources',
        'list',
        '--scope',
        scope,
        '--collection',
        'comments',
        '--task-id',
        'lyon',
        '--origin',
        f.transport.origin,
        '--allow-local',
        '--json',
        ...extra,
      ],
      {
        directory: f.directory,
        fetchImpl: f.transport.fetch,
        stdout: { write: (v) => (stdout += v) },
        stderr: { write: (v) => (stderr += v) },
      },
    );
    assert.equal(status, 0, stderr);
    return JSON.parse(stdout).data;
  };
  const first = await page();
  assert.deepEqual(first.items, []);
  const last = await page(
    '--after',
    first.nextAfter,
    '--epoch',
    first.epoch,
    '--checkpoint',
    first.checkpoint,
  );
  assert.equal(last.items[0].id, 'comment-1');
  assert.equal(last.changeCursor, null);
  assert.deepEqual(calls, [
    thread,
    { ...thread, after: 'next', epoch: 'edition', checkpoint: '6' },
  ]);
});

test('comment filters require a project and a complete snapshot before continuing', async () => {
  const client = { get: () => assert.fail('Invalid selectors must stay local') };
  for (const change of [
    { scope: 'memory:atelier' },
    { scope: 'personal:member' },
    { after: 'next', epoch: 'edition' },
    { after: 'next', checkpoint: '6' },
    { taskState: 'v2' },
  ]) {
    await assert.rejects(readResources(client, { ...thread, ...change }), {
      code: 'invalid_arguments',
    });
  }
});

for (const collection of ['history', 'questions', 'agentRuns']) {
  test(
    'a scoped ' + collection + ' read keeps the ticket and refuses a broader response',
    async () => {
      const calls = [];
      const query = { ...thread, collection };
      const data =
        collection === 'history'
          ? { key: 'lyon', dataType: 'ProjectTaskDetails' }
          : { task: 'lyon' };
      let row = { id: 'answer', data };
      const client = {
        async get(route, input) {
          calls.push([route, input]);
          return { scope, collection, items: [row], changeCursor: null };
        },
      };
      assert.deepEqual((await readResources(client, query)).items, [row]);
      assert.deepEqual(calls, [['resources', query]]);
      row = {
        ...row,
        data: collection === 'history' ? { key: 'lyon', dataType: 'Project' } : { task: 'lille' },
      };
      await assert.rejects(readResources(client, query), { code: 'invalid_response' });
      await assert.rejects(readResources(client, { ...query, scope: 'personal:someone' }), {
        code: 'invalid_arguments',
      });
      assert.equal(calls.length, 2);
    },
  );
}

test('unsupported or ignored comment filters never trigger a project-wide retry', async () => {
  for (const [result, code] of [
    [
      new AgentError('invalid_checklist_filter', 'Unavailable.', { status: 400 }),
      'invalid_checklist_filter',
    ],
    [new AgentError('forbidden', 'Read denied.', { status: 403 }), 'forbidden'],
    [{ items: [{ id: 'c', data: { task: 'lille' } }] }, 'invalid_response'],
    [{ items: [{ id: 'other', data: { task: 'lyon' } }] }, 'invalid_response'],
    [{ items: [], changeCursor: 'project-feed' }, 'invalid_response'],
  ]) {
    const calls = [];
    const client = {
      async get(route, query) {
        calls.push({ route, query });
        if (result instanceof Error) {
          throw result;
        }
        return result;
      },
    };
    const query = { ...thread, id: 'c' };
    await assert.rejects(readResources(client, query), (error) => {
      assert.equal(error.code, code);
      if (code === 'forbidden') {
        assert.equal(error, result);
      }
      if (code === 'invalid_checklist_filter') {
        assert.match(error.message, /comments.*taskId/);
        assert.match(error.remediation, /exact comment/i);
      }
      return true;
    });
    assert.deepEqual(calls, [{ route: 'resources', query }]);
  }
});

test('stdio keeps comment id and parent taskId distinct on both resource tools', async (t) => {
  const client = new Client({ name: 'task-comments', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./fixtures/comment-reader.mjs', import.meta.url))],
    stderr: 'pipe',
  });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  for (const name of ['tasker_read_tasks', 'tasker_resources']) {
    const ask = (args) => client.callTool({ name, arguments: args });
    const page = await ask(thread);
    assert.notEqual(page.isError, true, JSON.stringify(page.content));
    assert.deepEqual(
      page.structuredContent.data.items.map((row) => row.id),
      ['comment-1'],
    );
    const wrong = await ask({ ...thread, id: 'comment-2' });
    assert.deepEqual(wrong.structuredContent.data.items, []);
    const exact = await ask({ scope, collection: 'comments', id: 'comment-2' });
    assert.equal(exact.structuredContent.data.items[0].data.task, 'lille');
    const unsupported = await ask({ ...thread, taskId: 'legacy' });
    assert.equal(unsupported.isError, true);
    assert.match(unsupported.structuredContent.error.remediation, /exact comment/i);
    const tool = tools.find((entry) => entry.name === name);
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.match(tool.inputSchema.properties.taskId.description, /comments/i);
  }
});
