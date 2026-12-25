import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Ajv from 'ajv';
import { toJSONSchema } from 'zod/v4';
import { collaborationSchemas, collaborationTools } from '../src/collaboration.mjs';
const tools = JSON.parse(await readFile(new URL('../remote/tool-catalog.json', import.meta.url)));
test('remote catalogue has bounded explicit schemas and honest write annotations', () => {
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length);
  const ajv = new Ajv({
    strict: false,
    formats: {
      uuid: /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i,
      int64: { type: 'number', validate: Number.isSafeInteger },
    },
  });
  for (const tool of tools) {
    assert.match(tool.name, /^(tasker|fitness)_[a-z_]+$/);
    assert.ok(tool.title && tool.description);
    assert.equal(tool.inputSchema.type, 'object');
    assert.equal(tool.inputSchema.additionalProperties, false);
    ajv.compile(tool.inputSchema);
    if (tool.write) {
      assert.equal(
        tool.destructive,
        tool.name.startsWith('tasker_feedback_')
          ? tool.name.endsWith('_media_remove')
          : ![
              'tasker_attachment_add',
              'tasker_send_invitation',
              'tasker_send_message',
              'tasker_coach_update',
              'tasker_notification_update',
              'tasker_notification_filter',
              'tasker_edit_task_follow',
            ].includes(tool.name) && !tool.name.endsWith('_cleanup_preview'),
        tool.name,
      );
    }
    assert.ok(!tool.route || /^[a-z]+(?:[-/][a-z]+)*$/.test(tool.route));
  }
  const execute = tools.find((t) => t.name.endsWith('_execute_command'));
  assert.equal(execute.write, true);
  const validate = ajv.compile(execute.inputSchema);
  assert.equal(validate({}), false);
  assert.equal(validate({ url: 'https://example.com' }), false);
  const prepare = tools.find((t) => t.name.endsWith('_prepare_command'));
  assert.ok(!prepare.write);
  assert.deepEqual(
    execute.inputSchema.properties.kind.enum,
    prepare.inputSchema.properties.kind.enum,
  );
  assert.ok(!tools.some((t) => /upload|local|profile|permission/.test(t.name)));
});

test('hosted conversations and invitations match local fields, grants and routes', () => {
  for (const local of collaborationTools) {
    const host = tools.find((tool) => tool.name === local.name);
    assert.ok(host, local.name);
    for (const key of ['route', 'scopes', 'write', 'destructive']) {
      assert.deepEqual(host[key], local[key], `${local.name}.${key}`);
    }
    assert.equal(host.method ?? 'GET', local.method, local.name);
    const schema = toJSONSchema(collaborationSchemas[local.name], { io: 'input' });
    assert.deepEqual(
      Object.keys(host.inputSchema.properties).sort(),
      Object.keys(schema.properties).sort(),
      local.name,
    );
    assert.deepEqual(
      new Set(host.inputSchema.required ?? []),
      new Set(schema.required ?? []),
      local.name,
    );
  }
});

test('every command can request its exact permission without unrelated write grants', async () => {
  const { default: catalog } = await import('../src/command-catalog.mjs');
  for (const [kind, command] of Object.entries(catalog.commands)) {
    const tool = tools.find(
      (candidate) =>
        candidate.route === 'commands' &&
        candidate.name.includes('_edit_') &&
        candidate.inputSchema.properties.kind.enum.includes(kind),
    );
    assert.ok(tool, kind);
    assert.deepEqual(
      tool.scopes,
      kind === 'task.follow' ? ['tasks:read', 'tasks:follow'] : [command.permission],
      kind,
    );
    assert.equal(tool.route, 'commands');
    for (const accepted of tool.inputSchema.properties.kind.enum) {
      assert.equal(catalog.commands[accepted].permission, command.permission);
    }
    const validate = new Ajv({ strict: false }).compile(tool.inputSchema);
    const input = {
      operationId: '00000000-0000-4000-8000-000000000001',
      issuedAt: 1,
      kind,
      scope: 'project:example',
      id: 'record',
      epoch: 'epoch',
      expectedRevision: null,
      data: {},
    };
    assert.equal(validate(input), true, kind);
    const other = Object.keys(catalog.commands).find(
      (name) => catalog.commands[name].permission !== command.permission,
    );
    assert.equal(validate({ ...input, kind: other }), false, `${kind} must reject ${other}`);
  }
});

test('text readers require the same single-file selection and grants as their image peers', () => {
  for (const kind of ['ticket', 'project']) {
    const name = 'tasker_' + kind + '_view_';
    const text = tools.find((tool) => tool.name === name + 'text');
    const image = tools.find((tool) => tool.name === name + 'image');
    assert.ok(text, name + 'text');
    assert.deepEqual(text.inputSchema, image.inputSchema);
    assert.deepEqual(text.scopes, image.scopes);
    assert.equal(text.write, false);
    assert.ok(!text.destructive);
  }
});

test('personal preferences, project files and ticket search have distinct read and write grants', () => {
  for (const [name, route, scopes, write] of [
    ['tasker_task_search', 'tasks/search', ['tasks:read'], false],
    ['tasker_project_files', 'project/files', ['projects:read', 'projectfiles:read'], false],
    ['tasker_project_view_image', undefined, ['projects:read', 'projectfiles:read'], false],
    ['tasker_coach_settings', 'coach/settings', ['coach:read'], false],
    ['tasker_coach_update', 'coach/settings', ['coach:read', 'coach:write'], true],
    [
      'tasker_notification_filter',
      'notification/filter',
      ['notifications:read', 'notifications:write'],
      true,
    ],
    ['tasker_notification_settings', 'notification/settings', ['notifications:read'], false],
    [
      'tasker_notification_update',
      'notification/settings',
      ['notifications:read', 'notifications:write'],
      true,
    ],
  ]) {
    const tool = tools.find((candidate) => candidate.name === name);
    assert.ok(tool, name);
    assert.deepEqual(tool.scopes, scopes, name);
    assert.equal(tool.route, route, name);
    assert.equal(tool.write, write, name);
    assert.equal(tool.destructive, false, name);
    if (route?.endsWith('/settings') || route === 'notification/filter') {
      const fields = tool.inputSchema.properties;
      assert.equal(Object.hasOwn(fields, 'scope'), false);
      assert.equal(Object.hasOwn(fields, 'userId'), false);
      if (write) {
        assert.equal(tool.method, 'POST');
      } else {
        assert.deepEqual(fields, {});
      }
    }
  }
});

test('hosted changes accepts one bounded opaque continuation with explicit task-state opt-in', () => {
  const changes = tools.find((tool) => tool.name === 'tasker_changes');
  assert.ok(changes);
  assert.equal(changes.route, 'changes');
  assert.equal(changes.write, false);
  assert.equal(changes.destructive, false);
  assert.deepEqual(changes.scopes, []);
  assert.deepEqual([...changes.inputSchema.required].sort(), ['collection', 'cursor', 'scope']);
  assert.deepEqual(changes.inputSchema.properties.taskState.enum, ['v1', 'v2']);
  const validate = new Ajv({ strict: false }).compile(changes.inputSchema);
  const base = { scope: 'project:work', collection: 'tasks', cursor: 'opaque+/=continuation' };
  for (const input of [base, { ...base, taskState: 'v1' }, { ...base, taskState: 'v2' }]) {
    assert.equal(validate(input), true);
  }
  for (const input of [
    { ...base, cursor: '' },
    { ...base, cursor: 'x'.repeat(4097) },
    { ...base, scope: '' },
    { ...base, collection: 'unknown' },
    { ...base, taskState: 'v3' },
    ...['after', 'archive', 'taskId', 'metricId', 'limit', 'pollSeconds'].map((key) => ({
      ...base,
      [key]: 'not-a-change-filter',
    })),
  ]) {
    assert.equal(validate(input), false);
  }
  assert.match(changes.description, /one bounded page/i);
  assert.match(changes.description, /pollAfterSeconds/);
  assert.match(changes.description, /normal read budget/);
});
