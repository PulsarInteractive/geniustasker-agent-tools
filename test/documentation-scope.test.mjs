import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import catalog from '../remote/tool-catalog.json' with { type: 'json' };
import { workflow } from '../src/workflows.mjs';
import { commandHelp, validateCommand } from '../src/commands.mjs';
import { searchMemory } from '../src/knowledge.mjs';
import { readResources } from '../src/resources.mjs';
import { readChanges } from '../src/changes.mjs';
import { documentationConfigurationSchema } from '../src/documentation-sync.mjs';

const invalid = { code: 'invalid_arguments' };
const scope = 'memory:guide';
const current = (kind, data) => {
  const id = randomUUID();
  return {
    kind,
    operationId: randomUUID(),
    issuedAt: Date.now(),
    expectedRevision: null,
    data,
    scope: kind === 'memory.create' ? 'memory:' + id : scope,
    epoch: id,
    id,
  };
};

test('documentation search and changes reject removed indexes before any read', async () => {
  const calls = [];
  const client = {
    get: async (route, input) => {
      calls.push(route);
      return { scope: input.scope, mode: 'search', items: [] };
    },
  };
  for (const collection of ['nodeIndex', 'nodes', 'edges']) {
    await assert.rejects(readResources(client, { scope, collection }), invalid);
    await assert.rejects(readChanges(client, { scope, collection, cursor: 'last' }), invalid);
  }
  await assert.rejects(
    searchMemory(client, { scope, collection: 'nodes', query: 'diagram' }),
    invalid,
  );
  assert.deepEqual(calls, []);
  assert.deepEqual(
    (await searchMemory(client, { scope, collection: 'pages', query: 'diagram' })).items,
    [],
  );
  assert.deepEqual(calls, ['knowledge']);
});

test('removed features have neither a local workflow nor a remote command path', () => {
  for (const topic of [
    'graph',
    'space-guides',
    'space-skills',
    'space-design',
    'design-image-review',
  ]) {
    assert.throws(() => workflow({ topic }), invalid);
  }
  const resources = catalog.find((t) => t.name === 'tasker_resources').inputSchema.properties
    .collection.enum;
  const changes = catalog.find((t) => t.name === 'tasker_changes').inputSchema.properties.collection
    .enum;
  assert.deepEqual([...resources].sort(), [...changes].sort());
  const search = catalog.find((t) => t.name === 'tasker_knowledge');
  assert.deepEqual(search.inputSchema.properties.collection.enum, ['pages']);
  assert.deepEqual(search.inputSchema.properties.mode.enum, ['search']);
  assert.ok(search.inputSchema.required.includes('query'));
  assert.ok(
    !('center' in search.inputSchema.properties) && !('depth' in search.inputSchema.properties),
  );
  for (const tool of catalog) {
    assert.doesNotMatch(tool.route ?? '', /^memory\/(?:catalog|design(?:$|\/|-))/);
    assert.doesNotMatch(
      tool.title + ' ' + tool.description,
      /\b(?:graphs?|playbooks|skills|design)\b/i,
    );
    assert.doesNotMatch(
      tool.name,
      /^tasker_(?:graph$|design_|memory_(?:design_discussion|catalog)$|edit_design_history$)/,
    );
    for (const name of tool.inputSchema.properties.collection?.enum ?? []) {
      assert.ok(!['nodeIndex', 'nodes', 'edges'].includes(name));
    }
  }
  for (const kind of [
    ...['node', 'edge'].flatMap((model) =>
      ['create', 'update', 'delete'].map((op) => 'memory.' + model + '.' + op),
    ),
    'memory.page.publishDesign',
    'memory.page.publishDesignSelection',
    'memory.design.pruneRevision',
  ]) {
    assert.throws(() => commandHelp({ kind }), invalid);
    assert.throws(() => validateCommand(current(kind, {})), invalid);
    for (const tool of catalog) {
      assert.ok(!tool.inputSchema.properties.kind?.enum?.includes(kind));
    }
  }
});

test('workspace restrictions never inspect diagram text, lesson titles or ordinary attachments', () => {
  for (const kind of ['graph', 'playbooks', 'design']) {
    assert.throws(
      () => validateCommand(current('memory.create', { title: 'Guide', kind })),
      invalid,
    );
  }
  for (const kind of [
    'design',
    'design-screen',
    'design-variant',
    'design-assessment',
    'design-thread',
    'design-review',
    'design-reply',
    'guide',
    'playbooks',
    'graph',
    'skill',
    'skills',
  ]) {
    assert.throws(
      () => validateCommand(current('memory.page.create', { title: 'Page', kind })),
      invalid,
    );
  }
  for (const kind of ['design', 'skill']) {
    const blocks = [
      {
        id: 'one',
        kind: 'component',
        component: { kind, scope, targetId: 'entry', presentation: 'link' },
      },
    ];
    assert.throws(
      () => validateCommand(current('memory.page.create', { title: 'Page', blocks })),
      invalid,
    );
  }
  const blocks = [
    { id: 'one', kind: 'mermaid', text: 'graph TD; A-->B' },
    { id: 'two', kind: 'code', language: 'text', text: 'Design -> Skills' },
    { id: 'three', kind: 'attachment', assetId: randomUUID(), text: 'Design references' },
  ];
  const cmd = current('memory.page.create', { title: 'Design lessons', kind: 'lesson', blocks });
  assert.deepEqual(validateCommand(cmd), cmd);
  assert.equal(
    documentationConfigurationSchema.safeParse({ formatVersion: 1, sources: [{ scope }] }).success,
    true,
  );
  for (const config of [{ graph: true }, { pages: false }]) {
    assert.equal(
      documentationConfigurationSchema.safeParse({
        formatVersion: 1,
        sources: [{ scope, ...config }],
      }).success,
      false,
    );
  }
});
