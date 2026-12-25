import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { assistantGuidance } from '../src/assistant-guidance.mjs';
import { withFeedbackDiscovery } from '../src/presentation.mjs';
import { help, main } from '../src/cli.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { commandHelp, validateCommand } from '../src/commands.mjs';
import {
  readNotificationSettings,
  updateNotification,
  updateProgressFilter,
} from '../src/notification-settings.mjs';
import { fixture } from './helpers.mjs';

const purposes = [
  'deadlines',
  'conversations',
  'invitations',
  'projects',
  'feedback',
  'coach',
  'goals',
  'levels',
  'tasks',
  'mentions',
  'project_questions',
  'ticket_comments',
  'ticket_updates',
  'agent_activity',
];
const initial = () => ({
  progress: {
    accountEnabled: true,
    goals: false,
    levels: true,
    taskThreshold: 'None',
    epoch: 'qa',
    revision: '7',
  },
  choices: purposes.map((purpose) => ({ purpose, enabled: null, generation: 'none' })),
});

test('read-only stdio distinguishes a followed ticket from enabled alerts and device delivery', async (t) => {
  const f = await fixture(t, () => assert.fail('Only the stdio process reads these fixtures'));
  const scope = 'project:atelier';
  const id = 'invitation';
  const capabilities = {
    permissions: ['projects:read', 'tasks:read', 'notifications:read'],
    commands: [],
    collections: [{ id: 'project' }, { id: 'tasks' }],
    writesAvailable: false,
    notificationSettingsRead: true,
    notificationSettingsWrite: false,
  };
  const task = { id, revision: '11', following: true, data: { title: 'Relire l’invitation' } };
  const selection = { scope, collection: 'tasks', id };
  const settings = initial();
  for (const choice of settings.choices) {
    if (['conversations', 'tasks', 'projects'].includes(choice.purpose)) {
      choice.enabled = choice.purpose !== 'projects';
      choice.generation = randomUUID();
    }
  }
  const reads = [
    ['me', {}, { actor: { ownerId: 'member' }, rateLimits: { tier: 'Free' } }],
    ['capabilities', {}, capabilities],
    ['resources', selection, { scope, collection: 'tasks', epoch: 'first', items: [task] }],
    ['notification/settings', {}, settings],
  ];
  const client = new Client({ name: 'ticket-alerts', version: '1' });
  t.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [
        fileURLToPath(new URL('./fixtures/read-only-session.mjs', import.meta.url)),
        f.directory,
        JSON.stringify(reads),
      ],
      stderr: 'pipe',
    }),
  );
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent.data;
  };
  assert.equal((await call('tasker_identity')).plan, 'Free');
  const caps = await call('tasker_capabilities');
  assert.equal(caps.writesAvailable, false);
  assert.deepEqual(caps.commands, []);
  const guide = await call('tasker_workflow', { topic: 'projects' });
  assert.equal((await call('tasker_read_tasks', selection)).items[0].following, true);
  const result = await call('tasker_notification_settings');
  assert.deepEqual(result, settings);
  assert.equal(result.choices.find((x) => x.purpose === 'projects').enabled, false);
  assert.match(caps.ticketAlerts.follow, /cannot change/);
  assert.match(caps.ticketAlerts.projects, /read.*cannot change/);
  assert.match(caps.ticketAlerts.delivery, /cannot confirm device delivery/);
  assert.match(
    caps.ticketAlerts.purposes,
    /projects.*assignments.*mentions.*project_questions.*ticket_comments.*ticket_updates.*agent_activity/,
  );
  const steps = guide.steps.join(' ');
  for (const word of [
    'following',
    'ticket_comments',
    'ticket_updates',
    'agent_activity',
    'projects',
    'false',
    'unset',
    'ask',
    'device delivery',
  ]) {
    assert.match(steps, new RegExp(word, 'i'));
  }
  for (const guidance of [client.getInstructions(), assistantGuidance('hosted')]) {
    for (const word of [
      'following',
      'ticket_comments',
      'ticket_updates',
      'agent_activity',
      'projects',
      'device delivery',
    ]) {
      assert.match(guidance, new RegExp(word, 'i'));
    }
  }
});

test('unknown or restricted notification access cannot imply a readable or writable choice', () => {
  for (const flags of [{}, { notificationSettingsRead: false, notificationSettingsWrite: true }]) {
    const caps = withFeedbackDiscovery({
      permissions: ['tasks:read', 'notifications:read', 'notifications:write'],
      collections: [{ id: 'tasks' }],
      commands: [],
      ...flags,
    });
    assert.match(caps.ticketAlerts.projects, /cannot verify/);
  }
  assert.equal(
    withFeedbackDiscovery({ permissions: ['tasks:read'], collections: [] }).ticketAlerts,
    undefined,
  );
  const allowed = withFeedbackDiscovery({
    permissions: ['tasks:read', 'tasks:follow', 'notifications:read', 'notifications:write'],
    collections: [{ id: 'tasks' }],
    commands: [{ kind: 'task.follow' }],
    notificationSettingsRead: true,
    notificationSettingsWrite: true,
  });
  assert.match(allowed.ticketAlerts.follow, /task\.follow/);
  assert.match(allowed.ticketAlerts.projects, /Ask before/);
});

test('one personal notification choice uses its exact generation and keeps other categories unset', async (t) => {
  assert.deepEqual(help().commands['notifications settings'].options, []);
  assert.deepEqual(help().commands['notifications update'].options, ['file']);
  const calls = [];
  const result = initial();
  const f = await fixture(t, async (url, init) => {
    assert.equal(new Headers(init.headers).get('x-tasker-notification-choices'), 'tickets');
    const body = init.body && JSON.parse(init.body);
    calls.push([init.method, url.pathname, url.search, body]);
    if (init.method === 'POST') {
      const row = result.choices.find((choice) => choice.purpose === body.purpose);
      if (row.generation !== body.expectedGeneration) {
        return Response.json({ error: { code: 'notification_choice_changed' } }, { status: 409 });
      }
      row.enabled = body.enabled;
      row.generation = randomUUID();
    }
    return Response.json(result);
  });
  const route = '/api/agents/v1/notification/settings';
  const run = async (...args) => {
    let stdout = '';
    let stderr = '';
    const rc = await main(
      ['notifications', ...args, '--origin', f.transport.origin, '--allow-local', '--json'],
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
  const before = await run('settings');
  assert.deepEqual(before, initial());
  const change = {
    purpose: 'deadlines',
    enabled: false,
    expectedGeneration: before.choices[0].generation,
  };
  const file = join(f.directory, 'deadline-alerts.json');
  await writeFile(file, JSON.stringify(change));
  const after = await run('update', '--file', file);
  assert.equal(after.choices[0].enabled, false);
  assert.notEqual(after.choices[0].generation, 'none');
  assert.deepEqual(after.choices.slice(1), before.choices.slice(1));
  assert.deepEqual(calls, [
    ['GET', route, '', undefined],
    ['POST', route, '', change],
  ]);
  await assert.rejects(updateNotification(f.client, change), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.code, 'notification_choice_changed');
    assert.match(error.remediation, /Reread/);
    return true;
  });
  assert.equal(calls.length, 3);
  const client = await connectLocalMcp(t, f.client);
  const restored = await client.callTool({
    name: 'tasker_notification_update',
    arguments: { ...change, enabled: true, expectedGeneration: after.choices[0].generation },
  });
  assert.equal(restored.structuredContent.data.choices[0].enabled, true);
  assert.equal(calls.length, 4);
});

test('each ticket alert changes independently, including agent activity', async (t) => {
  const state = initial();
  const calls = [];
  const f = await fixture(t, (url, init) => {
    assert.equal(url.pathname, '/api/agents/v1/notification/settings');
    assert.equal(new Headers(init.headers).get('x-tasker-notification-choices'), 'tickets');
    if (init.method === 'POST') {
      const request = JSON.parse(init.body);
      calls.push(request);
      const row = state.choices.find((item) => item.purpose === request.purpose);
      assert.equal(row.generation, request.expectedGeneration);
      row.enabled = request.enabled;
      row.generation = randomUUID();
    }
    return Response.json(state);
  });
  const client = await connectLocalMcp(t, f.client);
  for (const purpose of ['projects', ...purposes.slice(9)]) {
    const before = await readNotificationSettings(f.client);
    const row = before.choices.find((item) => item.purpose === purpose);
    const change = { purpose, enabled: purpose !== 'projects', expectedGeneration: row.generation };
    const result = await client.callTool({ name: 'tasker_notification_update', arguments: change });
    assert.deepEqual(calls.splice(0), [change]);
    const after = result.structuredContent.data;
    const saved = after.choices.find((item) => item.purpose === purpose);
    assert.equal(saved.enabled, change.enabled);
    assert.notEqual(saved.generation, row.generation);
    const siblings = (settings) => settings.choices.filter((item) => item.purpose !== purpose);
    assert.deepEqual(siblings(after), siblings(before));
    assert.deepEqual(after.progress, before.progress);
  }
});

test('a legacy nine-choice response cannot verify a read or a committed write', async (t) => {
  const state = initial();
  state.choices = state.choices.slice(0, 9);
  const calls = [];
  const change = { purpose: 'projects', enabled: false, expectedGeneration: 'none' };
  const f = await fixture(t, (url, init) => {
    assert.equal(url.pathname, '/api/agents/v1/notification/settings');
    assert.equal(new Headers(init.headers).get('x-tasker-notification-choices'), 'tickets');
    calls.push(init.method);
    if (init.method === 'POST') {
      assert.deepEqual(JSON.parse(init.body), change);
      const saved = state.choices.find((item) => item.purpose === change.purpose);
      saved.enabled = change.enabled;
      saved.generation = randomUUID();
    }
    return Response.json(state);
  });
  await assert.rejects(readNotificationSettings(f.client), { code: 'invalid_response' });
  await assert.rejects(updateNotification(f.client, change), (error) => {
    assert.equal(error.code, 'notification_settings_unavailable');
    assert.equal(error.details.execution, 'unknown');
    assert.equal(error.retryable, false);
    return true;
  });
  assert.deepEqual(calls, ['GET', 'POST']);
});

test('CLI and local MCP edit only the requested progress filter after an explicit read', async (t) => {
  const before = initial();
  const goals = before.choices.findIndex((choice) => choice.purpose === 'goals');
  assert.ok(goals >= 0);
  before.choices[goals] = { purpose: 'goals', enabled: true, generation: randomUUID() };
  const calls = [];
  const f = await fixture(t, async (url, init) => {
    const body = init.body && JSON.parse(init.body);
    calls.push([init.method, url.pathname, body]);
    if (init.method === 'GET') {
      return Response.json(before);
    }
    assert.equal(url.pathname, '/api/agents/v1/notification/filter');
    if (body.expectedRevision !== before.progress.revision) {
      return Response.json({ error: { code: 'notification_filter_changed' } }, { status: 409 });
    }
    const rev = String(Number(body.expectedRevision) + 1);
    before.progress.revision = rev;
    before.progress[body.setting] = body.value;
    return Response.json({ revision: rev, setting: body.setting, value: body.value });
  });
  const session = await connectLocalMcp(t, f.client);
  const read = async () =>
    (await session.callTool({ name: 'tasker_notification_settings', arguments: {} }))
      .structuredContent.data;
  const settings = await read();
  assert.equal(settings.choices[goals].enabled, true);
  assert.equal(settings.progress.goals, false);
  const filter = {
    setting: 'goals',
    value: true,
    epoch: settings.progress.epoch,
    expectedRevision: settings.progress.revision,
  };
  const reply = await session.callTool({ name: 'tasker_notification_filter', arguments: filter });
  assert.deepEqual(reply.structuredContent.data, { setting: 'goals', value: true, revision: '8' });
  const next = await read();
  assert.deepEqual(next.choices, settings.choices);
  assert.deepEqual(next.progress, { ...settings.progress, goals: true, revision: '8' });
  await assert.rejects(updateProgressFilter(f.client, filter), (error) => {
    assert.equal(error.status, 409);
    assert.match(error.remediation, /Reread/);
    return true;
  });
  const file = join(f.directory, 'threshold.json');
  const input = {
    epoch: filter.epoch,
    expectedRevision: next.progress.revision,
    setting: 'taskThreshold',
    value: 'Critical',
  };
  await writeFile(file, JSON.stringify(input));
  let stdout = '',
    stderr = '';
  const rc = await main(
    [
      'notifications',
      'filter',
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
  assert.deepEqual(JSON.parse(stdout).data, {
    setting: 'taskThreshold',
    value: 'Critical',
    revision: '9',
  });
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['GET', 'POST', 'GET', 'POST', 'POST'],
  );
  assert.deepEqual(calls[4][2], input);
});

test('filter inputs are paired, no update can set an account master, and no retry is silent', async (t) => {
  let count = 0;
  const f = await fixture(t, async () => {
    count++;
    return Response.json({ setting: 'goals', value: false, revision: '8' });
  });
  const input = { epoch: 'qa', expectedRevision: '7', setting: 'goals', value: true };
  for (const extra of [
    { userId: 'other' },
    { expectedRevision: '0' },
    { setting: 'accountEnabled' },
    { setting: 'taskThreshold' },
    { value: 'Critical' },
    { value: null },
  ]) {
    await assert.rejects(updateProgressFilter(f.client, { ...input, ...extra }), {
      code: 'invalid_arguments',
    });
  }
  assert.equal(count, 0);
  await assert.rejects(updateProgressFilter(f.client, input), { code: 'invalid_response' });
  assert.equal(count, 1);
  const settings = initial();
  const valid = { ...settings.progress };
  for (const progress of [
    undefined,
    { ...valid, revision: undefined },
    { ...valid, goals: 'false' },
    { ...valid, taskThreshold: 'Unknown' },
  ]) {
    await assert.rejects(
      readNotificationSettings({ get: async () => ({ ...settings, progress }) }),
      { code: 'invalid_response' },
    );
  }
});

test('MCP follows and unfollows only the selected ticket without changing notification categories', async (t) => {
  const scope = 'project:atelier';
  const id = 'lyon';
  const epoch = 'current';
  const ticket = { id, revision: '7', following: false, data: { title: 'Relire le devis' } };
  const settings = initial();
  const projects = settings.choices.find((choice) => choice.purpose === 'projects');
  projects.enabled = false;
  projects.generation = randomUUID();
  const writes = [];
  const f = await fixture(t, async (url, init) => {
    if (url.pathname.endsWith('/notification/settings') && init.method === 'GET') {
      assert.equal(new Headers(init.headers).get('x-tasker-notification-choices'), 'tickets');
      return Response.json(settings);
    }
    assert.equal(new Headers(init.headers).has('x-tasker-notification-choices'), false);
    if (url.pathname.endsWith('/resources')) {
      assert.deepEqual(Object.fromEntries(url.searchParams), { scope, collection: 'tasks', id });
      return Response.json({ scope, epoch, collection: 'tasks', items: [ticket] });
    }
    assert.equal(url.pathname, '/api/agents/v1/commands');
    assert.equal(init.method, 'POST');
    const request = JSON.parse(init.body);
    writes.push(request);
    assert.equal(request.expectedRevision, ticket.revision);
    ticket.following = request.data.follow;
    ticket.revision = String(Number(ticket.revision) + 1);
    return Response.json({
      operationId: request.operationId,
      scope,
      epoch,
      kind: request.kind,
      cursor: ticket.revision,
      items: [{ id, revision: ticket.revision, collection: 'tasks', deleted: false }],
      affectedCollections: ['tasks'],
    });
  });
  const client = await connectLocalMcp(t, f.client);
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent.data;
  };
  const read = () => call('tasker_read_tasks', { scope, collection: 'tasks', id });
  assert.deepEqual(await call('tasker_notification_settings', {}), settings);
  const kind = 'task.follow';
  assert.equal(commandHelp({ kind }).permission, 'tasks:follow');
  assert.deepEqual(commandHelp({ kind }).requiredFields, ['follow']);
  const permissions = ['tasks:read', 'tasks:follow'];
  assert.deepEqual(commandHelp({ kind }).requiredPermissions, permissions);
  assert.deepEqual((await call('tasker_command_help', { kind })).requiredPermissions, permissions);
  assert.equal(Object.hasOwn(commandHelp({ kind: 'task.update' }), 'requiredPermissions'), false);
  for (const follow of [true, false]) {
    const current = await read();
    assert.equal(current.items[0].following, !follow);
    const draft = {
      kind,
      scope,
      id,
      epoch: current.epoch,
      expectedRevision: current.items[0].revision,
      data: { follow },
    };
    const { request } = await call('tasker_prepare_command', draft);
    for (const change of [
      { expectedRevision: null },
      { data: { follow, userId: 'other' } },
      { data: { follow: 'yes' } },
    ]) {
      assert.throws(() => validateCommand({ ...request, ...change }), {
        code: 'invalid_arguments',
      });
    }
    const result = await call('tasker_edit_task_follow', request);
    assert.equal(result.receipt.operationId, request.operationId);
    assert.deepEqual(writes.at(-1), request);
    assert.equal(
      (await call('tasker_retry_command', { operationId: request.operationId })).source,
      'local_receipt',
    );
    assert.equal((await read()).items[0].following, follow);
    assert.deepEqual(await call('tasker_notification_settings', {}), settings);
  }
  assert.equal(writes.length, 2);
});

test('a follow conflict or denial keeps the exact request and gives specific recovery steps', async (t) => {
  const scope = 'project:atelier',
    id = 'invitation',
    epoch = 'current';
  const calls = [];
  const f = await fixture(t, async (url, init) => {
    assert.equal(url.pathname, '/api/agents/v1/commands');
    assert.equal(init.method, 'POST');
    calls.push(JSON.parse(init.body));
    const code = ['revision_conflict', 'agent_permission_denied', 'idempotency_mismatch'][
      calls.length - 1
    ];
    const denied = code === 'agent_permission_denied';
    return Response.json(
      {
        error: {
          code,
          remediation: denied ? 'review_grant' : 'reread_record',
          execution: denied ? 'not_started' : 'unknown',
          retryable: false,
        },
      },
      { status: denied ? 403 : 409 },
    );
  });
  const client = await connectLocalMcp(t, f.client);
  for (const [expectedRevision, code, message] of [
    [
      '10',
      'revision_conflict',
      /Reread.*following.*already matches.*reassignment.*receipt.*latest revision/,
    ],
    ['11', 'agent_permission_denied', /tasks:read.*tasks:follow.*profile/],
    [
      '12',
      'idempotency_mismatch',
      /Stop.*original receipt.*original session.*same connection and profile.*Do not send/,
    ],
  ]) {
    const input = {
      kind: 'task.follow',
      scope,
      id,
      epoch,
      expectedRevision,
      data: { follow: code !== 'revision_conflict' },
    };
    const prepared = await client.callTool({ name: 'tasker_prepare_command', arguments: input });
    const { request } = prepared.structuredContent.data;
    const result = await client.callTool({ name: 'tasker_edit_task_follow', arguments: request });
    assert.equal(result.isError, true);
    const error = result.structuredContent.error;
    assert.equal(error.code, code);
    assert.equal(error.operationId, request.operationId);
    assert.equal(error.retryable, false);
    assert.match(error.remediation, message);
    assert.deepEqual(calls.at(-1), request);
  }
  assert.equal(calls.length, 3);
});

test('an uncertain reply requires a fresh read and never triggers a second notification write', async (t) => {
  let calls = 0;
  const f = await fixture(t, async () => {
    calls++;
    throw new Error('Lost acknowledgement');
  });
  const change = { purpose: 'tasks', enabled: true, expectedGeneration: 'none' };
  for (const extra of [
    { scope: 'project:work' },
    { userId: 'owner' },
    { enabled: null },
    { purpose: 'device' },
    { purpose: 'follow' },
    { expectedGeneration: '0' },
  ]) {
    await assert.rejects(updateNotification(f.client, { ...change, ...extra }), {
      code: 'invalid_arguments',
    });
  }
  assert.equal(calls, 0);
  await assert.rejects(updateNotification(f.client, change), (error) => {
    assert.equal(error.details.execution, 'unknown');
    assert.match(error.remediation, /Reread/);
    return true;
  });
  assert.equal(calls, 1);
});

test('a late settings failure keeps the no-repeat instruction and support ID in MCP', async (t) => {
  const change = { purpose: 'invitations', enabled: false, expectedGeneration: randomUUID() };
  const refusal = {
    code: 'notification_settings_unavailable',
    message: 'Do not repeat the change. Check the current choices in the app.',
    requestId: 'support-reference',
    execution: 'unknown',
    retryable: false,
    remediation: 'contact_support',
  };
  let calls = 0;
  const f = await fixture(t, (url, init) => {
    calls++;
    assert.equal(url.pathname, '/api/agents/v1/notification/settings');
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), change);
    return Response.json({ error: refusal }, { status: 503 });
  });
  const client = await connectLocalMcp(t, f.client);
  const result = await client.callTool({ name: 'tasker_notification_update', arguments: change });
  assert.equal(calls, 1);
  assert.equal(result.isError, true);
  assert.deepEqual(result.structuredContent.error, refusal);
});

test('a successful category write requires a fresh generation for that exact choice', async (t) => {
  const change = { purpose: 'conversations', enabled: false, expectedGeneration: randomUUID() };
  const reply = initial();
  const choice = reply.choices.find((item) => item.purpose === change.purpose);
  choice.enabled = change.enabled;
  choice.generation = change.expectedGeneration;
  const other = reply.choices.find((item) => item.purpose === 'invitations');
  other.enabled = true;
  other.generation = randomUUID();
  let calls = 0;
  const f = await fixture(t, () => {
    calls++;
    return Response.json(reply);
  });
  await assert.rejects(updateNotification(f.client, change), (error) => {
    assert.equal(error.code, 'notification_settings_unavailable');
    assert.equal(error.details.execution, 'unknown');
    assert.equal(error.retryable, false);
    assert.equal(error.remediation, 'contact_support');
    assert.equal(error.details.retryAfterSeconds, undefined);
    return true;
  });
  assert.equal(calls, 1);
});

test('incomplete or inconsistent personal choices cannot imply permission or delivery', async () => {
  const { choices } = initial();
  for (const rows of [
    choices.slice(1),
    [...choices].reverse(),
    [{ ...choices[0], enabled: true }, ...choices.slice(1)],
    [choices[1], ...choices.slice(1)],
  ]) {
    await assert.rejects(
      readNotificationSettings({ get: async () => ({ ...initial(), choices: rows }) }),
      {
        code: 'invalid_response',
      },
    );
  }
});
