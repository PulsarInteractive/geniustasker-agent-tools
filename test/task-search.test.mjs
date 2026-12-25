import test from 'node:test';
import assert from 'node:assert/strict';
import { main } from '../src/cli.mjs';
import { AgentError } from '../src/errors.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { searchTasks } from '../src/task-search.mjs';
import { fixture } from './helpers.mjs';

const scope = 'project:atelier';
const lyon = {
  id: 'ticket-lyon',
  title: 'Préparer l’invitation pour Lyon',
  taskId: null,
  taskNumber: 42,
  state: 'InProgress',
};
const lille = {
  ...lyon,
  id: 'ticket-lille',
  title: 'Préparer l’invitation pour Lille',
  taskNumber: 43,
};
const page = (items, next = null) => ({ scope, type: 'task', archive: false, items, next });

test('CLI follows an empty search window with the same project, query, status and opaque next value', async (t) => {
  const calls = [];
  const f = await fixture(t, async (url, init) => {
    calls.push([init.method, url.pathname, Object.fromEntries(url.searchParams)]);
    return Response.json(calls.length === 1 ? page([], 'cursor.1.25') : page([lyon]));
  });
  const run = async (...extra) => {
    let stdout = '';
    let stderr = '';
    const rc = await main(
      [
        'tasks',
        'search',
        '--scope',
        scope,
        '--query',
        '#42',
        '--status',
        'InProgress',
        '--origin',
        f.transport.origin,
        '--allow-local',
        '--json',
        ...extra,
      ],
      {
        directory: f.directory,
        fetchImpl: f.transport.fetch,
        stdout: { write: (s) => (stdout += s) },
        stderr: { write: (s) => (stderr += s) },
      },
    );
    assert.equal(rc, 0, stderr);
    return JSON.parse(stdout).data;
  };
  const first = await run();
  assert.deepEqual(first, page([], 'cursor.1.25'));
  assert.equal(calls.length, 1);
  assert.deepEqual(await run('--after', first.next), page([lyon]));
  const query = { scope, q: '#42', status: 'InProgress' };
  assert.deepEqual(calls, [
    ['GET', '/api/agents/v1/tasks/search', query],
    ['GET', '/api/agents/v1/tasks/search', { ...query, after: first.next }],
  ]);
});

test('MCP returns both matching tickets and reads a revision only for the selected id', async (t) => {
  const calls = [];
  const client = await connectLocalMcp(t, {
    async get(route, query) {
      calls.push({ route, query });
      if (route === 'tasks/search') {
        return page([lyon, lille]);
      }
      return { scope, collection: 'tasks', items: [{ id: lille.id, revision: '17', data: lille }] };
    },
  });
  const tool = (await client.listTools()).tools.find((item) => item.name === 'tasker_task_search');
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.deepEqual(Object.keys(tool.inputSchema.properties).sort(), [
    'after',
    'q',
    'scope',
    'status',
  ]);
  const search = { scope, q: 'Préparer l’invitation' };
  const matches = await client.callTool({ name: tool.name, arguments: search });
  assert.deepEqual(matches.structuredContent.data, page([lyon, lille]));
  assert.deepEqual(calls, [{ route: 'tasks/search', query: search }]);
  const selected = { scope, collection: 'tasks', id: lille.id };
  const read = await client.callTool({ name: 'tasker_read_tasks', arguments: selected });
  assert.equal(read.structuredContent.data.items[0].revision, '17');
  assert.deepEqual(calls[1], { route: 'resources', query: selected });
});

test('status alone, project numbers and exact ids work without widening the request', async () => {
  const calls = [];
  const client = {
    async get(route, query) {
      calls.push({ route, query });
      return page([{ ...lyon, state: query.status ?? lyon.state }]);
    },
  };
  for (const selector of [
    { status: 'New' },
    { status: 'Paused' },
    { status: 'Done' },
    { q: 'QA-42' },
    { q: 'id:ticket-lyon', status: 'InProgress' },
  ]) {
    const query = { scope, ...selector };
    const result = await searchTasks(client, query);
    assert.equal(result.items[0].id, lyon.id);
    assert.deepEqual(calls.pop(), { route: 'tasks/search', query });
  }
  for (const invalid of [
    {},
    { status: 'Completed' },
    { q: ' ' },
    { q: 'one\ntwo' },
    { q: 'a'.repeat(129) },
    { q: 'id:' },
    { q: 'id:two words' },
    { q: 'Lyon', after: 'a'.repeat(513) },
    { q: 'Lyon', scope: 'memory:atelier' },
    { q: 'Lyon', archive: true },
  ]) {
    await assert.rejects(searchTasks(client, { scope, ...invalid }), { code: 'invalid_arguments' });
  }
  assert.equal(calls.length, 0);
});

test('results stay bounded and context changes or lost permissions never cause a fallback', async () => {
  const query = { scope, q: 'id:ticket-lyon', status: 'InProgress', after: 'cursor.1.25' };
  for (const invalid of [
    { ...page([]), scope: 'project:other' },
    { ...page([]), archive: true },
    { ...page([]), type: 'document' },
    page([lille]),
    page([{ ...lyon, state: 'Done' }]),
    page([], query.after),
    page(Array(26).fill(lyon)),
  ]) {
    await assert.rejects(searchTasks({ get: async () => invalid }, query), {
      code: 'invalid_response',
    });
  }
  for (const [code, status] of [
    ['project_search_reset_required', 409],
    ['forbidden', 403],
  ]) {
    const calls = [];
    const client = {
      async get(route, input) {
        calls.push({ route, input });
        throw new AgentError(code, 'Read refused.', { status });
      },
    };
    await assert.rejects(searchTasks(client, query), (error) => {
      assert.equal(error.code, code);
      assert.equal(error.status, status);
      if (status === 409) {
        assert.match(error.remediation, /restart.*no after/);
      }
      return true;
    });
    assert.deepEqual(calls, [{ route: 'tasks/search', input: query }]);
  }
});

test('title punctuation and numeric titles allow a scoped second check with no automatic broadening', async (t) => {
  const calls = [];
  const ticket = { ...lyon, title: 'L’invitation 2026' };
  const other = { ...lille, taskNumber: 2026, title: 'Renouveler la licence' };
  const client = await connectLocalMcp(t, {
    async get(route, query) {
      calls.push({ route, query });
      assert.equal(route, 'tasks/search');
      const items =
        query.q === '2026' ? [other] : [ticket, other].filter((row) => row.title.includes(query.q));
      return page(items);
    },
  });
  const tools = await client.listTools();
  const tool = tools.tools.find((s) => s.name === 'tasker_task_search');
  assert.match(tool.inputSchema.properties.q.description, /Digits alone.*distinctive title word/);
  const lookup = async (q) =>
    (await client.callTool({ name: tool.name, arguments: { scope, q } })).structuredContent.data
      .items;
  assert.deepEqual(await lookup("L'invitation"), []);
  assert.equal(calls.length, 1);
  assert.deepEqual(await lookup('2026'), [other]);
  assert.deepEqual(await lookup('invitation'), [ticket]);
  assert.deepEqual(
    calls.map((c) => c.query),
    ["L'invitation", '2026', 'invitation'].map((q) => ({ scope, q })),
  );
});
