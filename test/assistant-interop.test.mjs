import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import pkg from '../package.json' with { type: 'json' };
import assert from 'node:assert/strict';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { Client } from '@modelcontextprotocol/client';
import { createMcpServer } from '../src/mcp.mjs';
import { help, parse } from '../src/cli.mjs';
import { assistantGuidance } from '../src/assistant-guidance.mjs';
import catalog from '../remote/tool-catalog.json' with { type: 'json' };
import guides from '../remote/workflows.json' with { type: 'json' };
import commands from '../src/command-catalog.mjs';

async function connect(t) {
  const calls = [];
  const server = createMcpServer({
    get: async (route, args) => {
      calls.push({ route, args: JSON.parse(JSON.stringify(args)) });
      return { scope: args.scope, mode: args.mode, items: [] };
    },
  });
  const client = new Client({ name: 'interoperability', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  const tools = (await client.listTools()).tools;
  return { calls, tools, client, call: (name, args) => client.callTool({ name, arguments: args }) };
}

test('ticket handoff keeps the link separate from the upload and lists only when authorized', () => {
  const guide = guides.topics.storage.steps.join(' ');
  assert.match(guide, /tasker_attachment_preview.*omit attachmentId.*storage:read.*inline/i);
  assert.match(
    guide,
    /operationId and issuedAt.*upload uses a separate operation.*identical request/i,
  );
  assert.match(guide, /agent_write_rate_limited.*resume the same upload.*temporary limit/i);
  const links = catalog.filter((tool) =>
    /^tasker_attachment_(add|remove|replace)$/.test(tool.name),
  );
  assert.equal(links.length, 3);
  for (const {
    inputSchema: { required },
  } of links) {
    for (const field of required) {
      assert.ok(guide.includes(field), field);
    }
  }
});

test('attachment discovery distinguishes a ticket description, an original and its link', async (t) => {
  const { tools } = await connect(t);
  const local = new Map(tools.map((tool) => [tool.name, tool]));
  const descriptions = local.get('tasker_resources').description;
  assert.match(descriptions, /documents.*rich.*description/i);
  assert.match(descriptions, /tasker_storage_files/);
  assert.doesNotMatch(descriptions, /documents contains task attachments/);
  for (const entries of [local, new Map(catalog.map((tool) => [tool.name, tool]))]) {
    const preview = entries.get('tasker_attachment_preview');
    assert.match(preview.description, /operationId/);
    assert.match(preview.description, /issuedAt/);
    assert.ok(!preview.inputSchema.required.includes('attachmentId'));
    for (const action of ['add', 'replace', 'remove']) {
      const schema = entries.get('tasker_attachment_' + action).inputSchema;
      assert.equal(schema.required.includes('assetId'), action !== 'remove');
      if (action === 'remove') {
        assert.equal(Object.hasOwn(schema.properties, 'assetId'), false);
      } else {
        const field = schema.properties.assetId;
        assert.equal(field.type, 'string');
        assert.equal(field.format, 'uuid');
      }
    }
  }
});

test('published hosted tools have a working local counterpart and the same permission partitions', async (t) => {
  const { tools, client, calls, call } = await connect(t);
  const local = new Map(tools.map((tool) => [tool.name, tool]));
  assert.equal(tools.length, local.size);
  for (const [command, name, flag] of [
    ['coach settings', 'tasker_coach_settings', 'coachSettingsRead'],
    ['coach update', 'tasker_coach_update', 'coachSettingsWrite'],
    ['notifications settings', 'tasker_notification_settings', 'notificationSettingsRead'],
    ['notifications update', 'tasker_notification_update', 'notificationSettingsWrite'],
    ['notifications filter', 'tasker_notification_filter', 'notificationSettingsWrite'],
    ['projects files', 'tasker_project_files', 'projectFilesRead'],
    ['media prepare', 'tasker_media_prepare', 'projectFileAdd'],
    ['media prepare', 'tasker_media_prepare', 'mediaUploadAvailable'],
  ]) {
    assert.ok(help(command).commands[command].summary.includes(flag), command);
    assert.ok(local.get(name).description.includes(flag), name);
  }
  assert.equal(client.getInstructions(), assistantGuidance('local'));
  assert.throws(() => assistantGuidance('inferred'));
  for (const surface of ['hosted', 'local']) {
    const guidance = assistantGuidance(surface);
    assert.match(guidance, /collections, commands and feature flags/);
    assert.match(guidance, /Starter or Pro/);
    assert.match(guidance, /documentationSync/);
  }
  const commandsByPermission = new Map();
  for (const host of catalog) {
    const tool = local.get(host.name);
    assert.ok(tool, host.name);
    if (host.write) {
      assert.equal(tool.annotations.readOnlyHint, false, host.name);
    }
    if (host.name.startsWith('tasker_edit_') && host.route === 'commands') {
      const field = tool.inputSchema.properties.kind;
      const kinds = field.enum ?? [field.const];
      assert.deepEqual(kinds, host.inputSchema.properties.kind.enum, host.name);
      for (const kind of kinds) {
        assert.ok(!commandsByPermission.has(kind), kind);
        const permission = commands.commands[kind].permission;
        if (kind === 'task.follow') {
          assert.equal(permission, 'tasks:follow');
          assert.deepEqual(host.scopes, ['tasks:read', permission], kind);
        } else {
          assert.deepEqual(host.scopes, [permission], kind);
        }
        commandsByPermission.set(kind, host.name);
      }
    }
    if (host.route === 'resources') {
      assert.deepEqual(
        new Set(
          tool.inputSchema.properties.collection.enum ?? [
            tool.inputSchema.properties.collection.const,
          ],
        ),
        new Set(host.inputSchema.properties.collection.enum),
        host.name,
      );
      assert.deepEqual(
        Object.keys(tool.inputSchema.properties).sort(),
        Object.keys(host.inputSchema.properties).sort(),
        host.name,
      );
    }
  }
  assert.deepEqual(new Set(commandsByPermission.keys()), new Set(Object.keys(commands.commands)));
  for (const [topic, definition] of Object.entries(guides.topics)) {
    const result = await call('tasker_workflow', { topic });
    assert.deepEqual(result.structuredContent.data, {
      topic,
      version: guides.version,
      ...definition,
    });
  }
  assert.equal(calls.length, 0);
});

test('scoped reads keep the selected snapshot, reject cross-collection requests and never invent a fallback', async (t) => {
  const { call, calls } = await connect(t);
  const project = { scope: 'project:iris', collection: 'project', id: 'iris' };
  const tasks = {
    scope: 'project:iris',
    collection: 'tasks',
    archive: 'active',
    taskState: 'v2',
    after: 'cursor',
    epoch: 'epoch-7',
    checkpoint: '17',
  };
  const search = { scope: 'memory:iris', mode: 'search', query: 'Relire le devis' };
  for (const [name, args] of [
    ['tasker_read_projects', project],
    ['tasker_read_tasks', tasks],
    ['tasker_knowledge', search],
  ]) {
    const result = await call(name, args);
    assert.ok(!result.isError, JSON.stringify(result.content));
  }
  assert.deepEqual(calls, [
    { route: 'resources', args: project },
    { route: 'resources', args: tasks },
    { route: 'knowledge', args: search },
  ]);
  for (const [name, args] of [
    ['tasker_read_projects', tasks],
    ['tasker_read_tasks', project],
    ['tasker_read_tasks', { ...tasks, checkpoint: undefined }],
    ['tasker_read_tasks', { ...tasks, collection: 'comments' }],
    ['tasker_knowledge', { ...search, scope: 'project:iris' }],
    [
      'tasker_edit_comments',
      {
        kind: 'task.create',
        scope: project.scope,
        epoch: 'epoch-7',
        id: 'abc',
        expectedRevision: null,
        data: { title: 'No change' },
        operationId: '34cb85b5-d60e-4ebe-9f04-0d0697e249c1',
        issuedAt: 100,
      },
    ],
  ]) {
    const result = await call(name, JSON.parse(JSON.stringify(args))).catch((error) => ({
      isError: error.code === -32602,
    }));
    assert.equal(result.isError, true, name);
  }
  assert.equal(calls.length, 3);
});

test('distributed skills and live instructions name actual tools and use the packaged version', async (t) => {
  const { tools, calls } = await connect(t);
  const known = new Set(tools.map((tool) => tool.name));
  // These host-selected file tools are never offered over stdio.
  const optionalHostedTools = new Set([
    'tasker_attachment_prepare_host_file',
    'tasker_attachment_upload_host_file',
    'tasker_message_prepare_host_file',
    'tasker_message_upload_host_file',
    'tasker_project_prepare_host_file',
    'tasker_project_upload_host_file',
    'tasker_space_prepare_host_file',
    'tasker_space_upload_host_file',
  ]);
  for (const name of optionalHostedTools) {
    assert.ok(!known.has(name));
    assert.ok(
      guides.topics.storage.steps.some((step) => step.includes(name)),
      name,
    );
  }
  const sources = [
    'README.md',
    'CHANGELOG.md',
    'remote/workflows.json',
    'src/assistant-guidance.mjs',
  ];
  for (const area of ['docs', 'skills']) {
    for (const file of await readdir(new URL('../' + area + '/', import.meta.url), {
      recursive: true,
    })) {
      if (file.endsWith('.md') || file.endsWith('openai.yaml')) {
        sources.push(area + '/' + file);
      }
    }
  }
  for (const file of sources) {
    let text = await readFile(new URL('../' + file, import.meta.url), 'utf8');
    if (file === 'CHANGELOG.md') {
      // Validate the pending and packaged guidance without rewriting historical releases.
      const [, ...entries] = text.split(/^## /m);
      const current = entries.findIndex((entry) => entry.split(/\s/, 1)[0] === pkg.version);
      assert.ok(current >= 0, 'Release notes missing for ' + pkg.version);
      text = entries.slice(0, current + 1).join('\n');
    }
    if (file.startsWith('docs/') || file.startsWith('skills/') || file === 'README.md') {
      for (const [line, args] of text.matchAll(
        /^(?:geniustasker|(?:codex mcp add \S+ -- )?npx -y --prefer-offline --ignore-scripts geniustasker-plugin@npm:@pulsarinteractive\/geniustasker@\S+) (.+)$/gm,
      )) {
        const argv = Array.from(
          args.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g),
          ([, single, double, word]) => single ?? double ?? word,
        );
        const { command, options } = parse(argv);
        if (
          [
            'workflow show',
            'commands describe',
            'docs status',
            'update check',
            'update install',
          ].includes(command)
        ) {
          continue;
        }
        const context = { production: 'tasker-beta', development: 'tasker-dev' }[
          options.environment
        ];
        assert.ok(context, file + ' omits the environment in ' + line);
        assert.equal(options.context, context, file + ' switches sessions in ' + line);
      }
    }
    assert.doesNotMatch(
      text,
      /\b(?:design (?:captures?|reviews?|discussions?|history|screens?)|workspace (?:skills?|playbooks?))\b/i,
      file + ' describes a retired feature',
    );
    for (const [name] of text.matchAll(/\btasker_[a-z][a-z0-9_]*[a-z0-9]\b/g)) {
      assert.ok(
        known.has(name) || optionalHostedTools.has(name),
        file + ' names an unknown tool ' + name,
      );
    }
    for (const [name] of text.matchAll(/@pulsarinteractive\/geniustasker@[\d.a-z-]+/g)) {
      assert.equal(name, pkg.name + '@' + pkg.version, file);
    }
    if (file.startsWith('skills/') || file === 'remote/workflows.json') {
      assert.doesNotMatch(
        text,
        /\bbeta\.\d+\b/,
        'Skills must discover connected capabilities instead of guessing from a release number in ' +
          file,
      );
    }
  }
  assert.equal(calls.length, 0);
});
