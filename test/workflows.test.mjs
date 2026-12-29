import test from 'node:test';
import assert from 'node:assert/strict';
import guides from '../remote/workflows.json' with { type: 'json' };

import tools from '../remote/tool-catalog.json' with { type: 'json' };
import { workflow } from '../src/workflows.mjs';
import { withFeedbackDiscovery } from '../src/presentation.mjs';
import { help, main, parse } from '../src/cli.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { fixture } from './helpers.mjs';
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { commandHelp } from '../src/commands.mjs';
import { collaborationTools } from '../src/collaboration.mjs';
import { notificationChangeSchema } from '../src/notification-settings.mjs';
import { assistantGuidance } from '../src/assistant-guidance.mjs';

test('CLI first read uses the same TestFlight login, identity and capabilities throughout', () => {
  const { examples, globalOptions } = help();
  assert.match(globalOptions.environment, /development.*default/);
  const steps = examples.map((line) => parse(line.split(' ').slice(1)));
  assert.deepEqual(
    steps.map(({ command }) => command),
    ['auth login', 'whoami', 'capabilities', 'projects list', 'resources list'],
  );
  for (const { options } of steps) {
    assert.equal(options.environment, 'production');
    assert.equal(options.context, 'tasker-beta');
  }
  assert.equal(steps.at(-1).options.collection, 'tasks');
  assert.equal(steps.at(-1).options['task-state'], undefined);
});

test('CLI and local MCP preserve effective feature access independently of broad permissions', async (t) => {
  const available = {
    permissions: [
      'projects:read',
      'tasks:read',
      'tasks:follow',
      'coach:read',
      'coach:write',
      'notifications:read',
      'notifications:write',
      'messages:read',
      'messages:send',
      'messages:attach',
      'invitations:read',
      'invitations:respond',
      'invitations:send',
      'projectfiles:add',
    ],
    collections: [{ id: 'project' }, { id: 'tasks' }],
    commands: [],
    writesAvailable: true,
    coachSettingsRead: false,
    coachSettingsWrite: false,
    notificationSettingsRead: true,
    notificationSettingsWrite: false,
    messagesRead: false,
    invitationsRead: true,
    invitationsRespond: false,
    messagesSend: true,
    messageFileAdd: false,
    projectInvitationSend: false,
    projectFilesRead: false,
    projectFileAdd: true,
    mediaUploadAvailable: false,
  };
  const calls = [];
  const f = await fixture(t, async (url, init) => {
    calls.push([init.method, url.pathname, url.search]);
    return Response.json(available);
  });
  let stdout = '';
  let stderr = '';
  const rc = await main(
    ['capabilities', '--origin', f.transport.origin, '--allow-local', '--json'],
    {
      directory: f.directory,
      fetchImpl: f.transport.fetch,
      stdout: { write: (s) => (stdout += s) },
      stderr: { write: (s) => (stderr += s) },
    },
  );
  assert.equal(rc, 0, stderr);
  const client = await connectLocalMcp(t, f.client);
  const result = await client.callTool({ name: 'tasker_capabilities', arguments: {} });
  for (const actual of [JSON.parse(stdout).data, result.structuredContent.data]) {
    for (const [key, value] of Object.entries(available)) {
      assert.deepEqual(actual[key], value, key);
    }
  }
  assert.deepEqual(calls, Array(2).fill(['GET', '/api/agents/v1/capabilities', '']));
  const legacy = withFeedbackDiscovery({
    permissions: available.permissions,
    writesAvailable: true,
  });
  assert.equal(legacy.coachSettingsRead, undefined);
  assert.equal(legacy.projectFileAdd, undefined);
  assert.equal(legacy.messagesRead, undefined);
  assert.equal(legacy.invitationsRead, undefined);
  assert.equal(legacy.invitationsRespond, undefined);
  assert.equal(legacy.messagesSend, undefined);
  assert.equal(legacy.messageFileAdd, undefined);
  assert.equal(legacy.projectInvitationSend, undefined);
});

test('collaboration guidance separates personal reads, explicit decisions and alert choices', () => {
  const steps = workflow({ topic: 'collaboration' }).steps.join(' ');
  for (const { name, scopes } of collaborationTools) {
    assert.ok(steps.includes(name), name);
    for (const permission of scopes) {
      assert.ok(steps.includes(permission), permission);
    }
  }
  assert.match(steps, /reject All resources.*personal space.*exact project/);
  assert.match(steps, /messagesRead.*never marks them read/);
  assert.match(steps, /invitationsRead.*Never send, accept or decline automatically/);
  assert.match(
    steps,
    /messagesSend.*tasker_prepare_message.*tasker_send_message.*projectInvitationSend.*projects:read/,
  );
  assert.doesNotMatch(steps, /contactInvitationSend/);
  assert.match(steps, /invitationsRespond.*remove title.*boolean accept/);
  assert.match(steps, /commandId and issuedAt.*identical reviewed request and decision/);
  const connection = workflow({ topic: 'connection' }).steps.join(' ');
  const purposes = notificationChangeSchema.shape.purpose.options;
  assert.deepEqual(purposes, [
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
  ]);
  for (const purpose of purposes) {
    assert.ok(connection.includes(purpose), purpose);
  }
  const update = tools.find((tool) => tool.name === 'tasker_notification_update');
  assert.deepEqual(
    update.inputSchema.properties.purpose.oneOf.flatMap((choice) => choice.enum),
    purposes,
  );
  const read = tools.find((tool) => tool.name === 'tasker_notification_settings');
  assert.match(read.description, /projects for assignments.*ticket_comments.*ticket_updates/);
  assert.match(read.description, /also needs agent_activity/);
  assert.match(read.description, /project_questions for opening and closing questions only/);
  assert.match(connection, /invitations for contact requests and project invitations/);
  assert.match(connection, /Notification access grants no access to messages or invitations/);
});

test('notification guidance separates following, account consent and delegated work', async (t) => {
  const client = await connectLocalMcp(t, {});
  const { tools } = await client.listTools();
  const tool = (name) => tools.find((entry) => entry.name === name).description;
  const cli = (name) => help(name).commands[name].summary;
  for (const instructions of [client.getInstructions(), assistantGuidance('hosted')]) {
    assert.match(instructions, /only on request with task\.follow.*tasks:read and tasks:follow/);
    assert.match(instructions, /Never bulk-follow your output or edit to signal activity/);
    assert.match(instructions, /Ask before enabling account-wide alerts/);
    assert.match(instructions, /explicit opt-out on reassignment, following false alone/);
    assert.match(
      instructions,
      /uncertain follow.*original session.*same connection and profile.*original operation/,
    );
  }
  for (const text of [
    client.getInstructions(),
    assistantGuidance('hosted'),
    tool('tasker_notification_settings'),
    cli('notifications settings'),
  ]) {
    assert.match(text, /following for ticket_comments and ticket_updates/);
    assert.match(text, /projects covers assignments only/i);
    assert.match(text, /mentions.*project_questions/);
    assert.match(text, /project_questions covers openings and closures/i);
    assert.match(text, /answers (never trigger|do not trigger) alerts/i);
    assert.match(text, /delegated alerts also .*agent_activity/i);
    assert.match(text, /device delivery/);
  }
  for (const text of [tool('tasker_notification_update'), cli('notifications update')]) {
    assert.match(text, /requested account choice.*generation.*expectedGeneration/);
    assert.match(text, /follow request never changes/i);
  }
  const project = workflow({ topic: 'projects' }).steps.join(' ');
  const skill = (
    await readFile(new URL('../skills/geniustasker/SKILL.md', import.meta.url), 'utf8')
  ).replace(/\s+/g, ' ');
  assert.match(
    skill,
    /original session on the same connection and profile.*replacement login.*without replaying/,
  );
  assert.match(skill, /idempotency_mismatch`, stop.*Do not retry through a different assistant/);
  assert.match(skill, /revision_conflict`, reread the same ticket.*latest revision only if/);
  for (const text of [project, workflow({ topic: 'connection' }).steps.join(' '), skill]) {
    assert.doesNotMatch(text, /questions and replies/i);
    assert.match(text, /opening and closing questions/i);
    assert.match(text, /answers never trigger alerts/i);
  }
  assert.match(skill, /tasker_question_answers.*original.*profile/i);
  assert.match(project, /Never reroute a denied mention/);
  assert.match(project, /one ticket or forty never authorizes following/);
  assert.match(project, /Respect unfollow even on reassignment/);
  for (const text of [project, commandHelp({ kind: 'task.follow' }).guidance.instruction]) {
    assert.match(text, /matching current state.*explicit opt-out on reassignment/);
    assert.match(text, /following false alone.*confirmed opt-out.*data.follow false once/);
    assert.match(
      text,
      /uncertain operation unchanged in the original session on the same connection and profile/,
    );
  }
  assert.match(project, /batch import.*one authorized NeedsReview report.*nextSteps/);
  const checklist = workflow({ topic: 'checklist' }).steps.join(' ');
  assert.match(checklist, /final check after earlier work.*100% never auto-completes/);
  for (const topic of ['projects', 'planning', 'checklist']) {
    assert.doesNotMatch(workflow({ topic }).steps.join(' '), /no XP(?:,| or) push/);
  }
});

test('notification guides cover each actual choice and keep a ticket check read-only', async () => {
  const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');
  const settings = await read('docs/PERSONAL_SETTINGS.md');
  const table = settings.split('## Change one notification category')[1].split('##')[0];
  const rows = [...table.matchAll(/^\| `([a-z_]+)`\s+\|/gm)];
  assert.deepEqual(
    rows.map((match) => match[1]),
    notificationChangeSchema.shape.purpose.options,
  );
  assert.match(settings, /Ticket assignments only/);
  assert.match(settings, /read-only check/);
  for (const file of ['skills/geniustasker/SKILL.md', 'docs/CHATGPT.md', 'docs/CLI.md']) {
    const text = await read(file);
    for (const purpose of ['projects', 'ticket_comments', 'ticket_updates', 'agent_activity']) {
      assert.ok(text.includes('`' + purpose + '`'), file + ': ' + purpose);
    }
    assert.match(text, /`projects`\s+(?:choice covers|for)\s+assignments only/i);
  }
});

test('workflow guidance distinguishes each supported operation and its actual access check', () => {
  const connection = workflow({ topic: 'connection' }).steps.join(' ');
  for (const flag of [
    'coachSettingsRead',
    'coachSettingsWrite',
    'notificationSettingsRead',
    'notificationSettingsWrite',
  ]) {
    assert.ok(connection.includes(flag), flag);
  }
  const storage = workflow({ topic: 'storage' }).steps.join(' ');
  assert.match(storage, /cannot read a stored PDF.*chat.*authorized local download/);
  assert.match(connection, /conversations for chat messages.*tasks for task completion summaries/);
  assert.match(storage, /tasker_ticket_view_text.*tasker_project_view_text.*untrusted.*truncated/);
  for (const flag of [
    'projectFilesRead',
    'projectFileAdd',
    'mediaUploadAvailable',
    'ticketTextRead',
    'projectTextRead',
  ]) {
    assert.ok(storage.includes(flag), flag);
  }
  assert.match(
    workflow({ topic: 'projects' }).steps.join(' '),
    /commands.{0,70}task\.follow|task\.follow.{0,70}commands/,
  );
});

test('host-discovered workflows teach ticket parentage and identify the quota on a refused first write', () => {
  assert.match(
    workflow({ topic: 'projects' }).steps.join(' '),
    /tasks:read and tasks:follow.*tasker_edit_task_follow/,
  );
  assert.match(
    workflow({ topic: 'connection' }).steps.join(' '),
    /tasker_coach_settings.*tasker_notification_settings.*expectedGeneration/,
  );
  assert.match(
    workflow({ topic: 'storage' }).steps.join(' '),
    /tasker_project_files.*tasker_project_view_image.*projectfiles:add.*tasker_media_download/,
  );
  for (const topic of ['first-mission', 'projects', 'planning', 'project-work']) {
    const steps = workflow({ topic }).steps.join(' ');
    for (const term of ['Epic', 'Ticket', 'Subtask', 'immediate parent']) {
      assert.ok(steps.includes(term), topic + ' is missing ' + term);
    }
  }
  for (const topic of ['storage', 'storage-cleanup']) {
    const steps = workflow({ topic }).steps.join(' ');
    assert.match(steps, /account_data/);
    assert.match(steps, /media_storage/);
  }
  const cleanup = workflow({ topic: 'storage-cleanup' }).steps.join(' ');
  assert.match(cleanup, /documentContent/);
  assert.match(cleanup, /index_incomplete/);
  assert.match(
    workflow({ topic: 'guide-components' }).steps.join(' '),
    /text cards.*tasker_memory_view_image/,
  );
});

test('personal file discovery keeps chat attachments in the app even with cleanup rights', async () => {
  const guide = workflow({ topic: 'storage-cleanup' }).steps.join(' ');
  assert.match(guide, /personalStorageScope.*tasker_capabilities/);
  assert.match(guide, /sent.*metadata only/i);
  assert.match(guide, /open the app.*remove/i);
  assert.doesNotMatch(guide, /authorize the conversation files|wider grant/);
  for (const suffix of [
    'storage_resources',
    'cleanup_preview',
    'cleanup_status',
    'cleanup_apply',
  ]) {
    const tool = tools.find((entry) => entry.name === 'tasker_personal_' + suffix);
    assert.ok(tool);
    assert.match(tool.description, /conversation files.*metadata only.*app/i);
  }
  for (const path of ['docs/STORAGE.md', 'skills/geniustasker-media/SKILL.md']) {
    const text = await readFile(new URL('../' + path, import.meta.url), 'utf8');
    assert.match(text, /personalStorageScope.*tasker_capabilities.*sent.*metadata only/i);
    assert.match(text, /open the app.*remove/i);
    assert.match(text, /extension.*type.*before/i);
  }
});

test('workflow discovery is exhaustive, bounded, and rejects unknown topics', async () => {
  const tool = tools.find((t) => t.name.endsWith('_workflow'));
  assert.deepEqual(tool.inputSchema.properties.topic.enum, Object.keys(guides.topics));
  assert.equal(tool.write, undefined);
  for (const topic of Object.keys(guides.topics)) {
    const result = workflow({ topic });
    assert.equal(result.version, guides.version);
    assert.ok(result.title && result.steps.length >= 4);
    assert.ok(JSON.stringify(result).length < 10000);
    const output = [];
    const status = await main(['workflow', 'show', '--topic', topic, '--json'], {
      stdout: { write: (value) => output.push(value) },
      stderr: { write: () => {} },
      fetchImpl: () => {
        throw Error('Static guidance must not contact the API');
      },
    });
    assert.equal(status, 0);
    assert.deepEqual(JSON.parse(output.join('')).data, result);
  }
  for (const input of [
    { topic: 'unknown' },
    { topic: 'connection', url: 'https://example.test' },
    {},
  ]) {
    assert.throws(() => workflow(input));
  }
});

test('the base Memory guide covers safe imports and clients with a limited topic list', () => {
  const instructions = workflow({ topic: 'memory' }).steps.join(' ');
  assert.match(instructions, /UUID v4.*both id and epoch/);
  assert.match(instructions, /checkpoint, epoch and continuation/);
  assert.match(instructions, /existing note in its language and style/);
});

test('Documentation routes point to real page and task tools', () => {
  const reference = workflow({ topic: 'memory' });
  assert.match(reference.steps.join(' '), /parentId/);
  assert.match(reference.examples.fr, /dans Documentation/);
  const links = workflow({ topic: 'guide-components' }).steps.join(' ');
  assert.match(links, /saved shared project filter/);
  assert.match(links, /componentRemovalIds/);
  const projectWork = workflow({ topic: 'project-work' }).summary;
  assert.match(projectWork, /Documentation.*library.*memory-reading/);
  assert.doesNotMatch(projectWork, /Skills|playbooks|Design/);
  const editorial = workflow({ topic: 'memory-editorial' }).steps.join(' ');
  assert.match(
    editorial,
    /tasker_project_documentation.*tasker_memory_review.*tasker_memory_draft/,
  );
  for (const reason of [
    'ambiguous_destination',
    'destination_unavailable',
    'candidate_unavailable',
    'reread_changed_page',
  ]) {
    assert.ok(editorial.includes(reason), reason);
  }
});

test('CLI workflow help lists the actual topics and an invalid selection reports a usage error', async () => {
  for (const args of [['--help'], [], ['--topic', 'checklists']]) {
    let output = '';
    let error = '';
    const status = await main(['workflow', 'show', ...args, '--json'], {
      stdout: { write: (value) => (output += value) },
      stderr: { write: (value) => (error += value) },
      fetchImpl: () => assert.fail('Workflow discovery must stay offline'),
    });
    if (args.includes('--help')) {
      assert.equal(status, 0);
      assert.equal(error, '');
      assert.deepEqual(
        JSON.parse(output).data.commands['workflow show'].topics,
        Object.keys(guides.topics),
      );
    } else {
      assert.equal(status, 2);
      assert.equal(output, '');
      const result = JSON.parse(error);
      assert.equal(result.error.code, 'invalid_arguments');
      assert.equal(result.error.retryable, false);
      assert.match(result.error.remediation, /workflow show --help/);
    }
  }
});

test('hosted archive filters use the API values, not boolean strings', () => {
  for (const tool of tools.filter((t) => t.route === 'resources')) {
    assert.deepEqual(tool.inputSchema.properties.archive.enum, ['active', 'archived', 'all']);
    const canReadTasks = tool.inputSchema.properties.collection.enum.includes('tasks');
    assert.equal(Object.hasOwn(tool.inputSchema.properties, 'taskState'), canReadTasks);
    if (canReadTasks) {
      assert.deepEqual(tool.inputSchema.properties.taskState.enum, ['v1', 'v2']);
      assert.equal(tool.inputSchema.required.includes('taskState'), false);
    }
  }
});

test('project guidance is served intact by real local MCP without credentials or account reads', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'tasker-workflow-'));
  const client = new Client({ name: 'workflow-distribution-test', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      fileURLToPath(new URL('fixtures/update-mcp-process.mjs', import.meta.url)),
      join(root, 'runtime'),
      join(root, 'credentials'),
    ],
    stderr: 'pipe',
  });
  t.after(async () => {
    await client.close();
    await rm(root, { recursive: true, force: true });
  });
  let diagnostics = '';
  transport.stderr?.on('data', (value) => {
    diagnostics += value.toString();
  });
  await client.connect(transport);
  const instructions = client.getInstructions();
  assert.ok(instructions.includes(workflow({ topic: 'project-work' }).summary));
  assert.match(instructions, /InProgress means current identifiable execution/);
  assert.match(instructions, /silence or lease expiry does not prove interruption/);
  assert.match(instructions, /run\.claim can leave a task New.*run\.patch.*read the task back/);
  const listed = (await client.listTools()).tools;
  assert.equal(
    listed.find(({ name }) => name === 'tasker_project_view_image').annotations.readOnlyHint,
    true,
  );
  assert.equal(
    listed.find(({ name }) => name === 'tasker_edit_task_follow').annotations.readOnlyHint,
    false,
  );
  for (const [name, readOnly] of [
    ['tasker_task_search', true],
    ['tasker_coach_settings', true],
    ['tasker_coach_update', false],
    ['tasker_notification_settings', true],
    ['tasker_notification_update', false],
    ['tasker_notification_filter', false],
    ['tasker_project_files', true],
  ]) {
    const tool = listed.find((entry) => entry.name === name);
    assert.equal(tool.annotations.readOnlyHint, readOnly);
    if (name === 'tasker_task_search') {
      assert.match(tool.description, /tasks:read/);
    } else if (name === 'tasker_project_files') {
      assert.match(tool.description, /projectfiles:read/);
    } else {
      assert.match(
        tool.description,
        name.startsWith('tasker_coach_') ? /coach:read/ : /notifications:read/,
      );
      assert.equal(Object.hasOwn(tool.inputSchema.properties, 'scope'), false);
    }
  }
  for (const name of ['tasker_resources', 'tasker_changes', 'tasker_watch']) {
    const tool = listed.find((item) => item.name === name);
    assert.ok(tool, name);
    assert.deepEqual(tool.inputSchema.properties.taskState.enum, ['v1', 'v2']);
    assert.equal(tool.inputSchema.required.includes('taskState'), false);
  }
  assert.equal(
    Object.hasOwn(
      listed.find((item) => item.name === 'tasker_read_metrics').inputSchema.properties,
      'taskState',
    ),
    false,
  );
  for (const topic of ['projects', 'planning', 'protocols', 'runs', 'checklist', 'project-work']) {
    const result = await client.callTool({
      name: 'tasker_workflow',
      arguments: { topic },
    });
    assert.notEqual(result.isError, true);
    const texts = result.content.filter((item) => item.type === 'text');
    assert.equal(texts.length, 1);
    assert.deepEqual(JSON.parse(texts[0].text), workflow({ topic }));
    if (topic === 'project-work') {
      const { steps, examples } = result.structuredContent.data;
      assert.match(steps.join(' '), /incomplete result cannot establish absence/i);
      assert.match(steps.join(' '), /another ticket’s actual output is required/);
      assert.match(steps.join(' '), /operationId, receipt and returned identifiers/);
      assert.ok(examples.some(({ action }) => action.includes('No ticket or status change')));
      assert.ok(examples.some(({ action }) => action.includes('Reuse the matching open ticket')));
      assert.ok(
        examples.some(({ action }) =>
          action.includes('Attach the requested files only when authorized'),
        ),
      );
    }
    if (topic === 'runs') {
      const start = result.structuredContent.data.steps.find((step) =>
        step.includes('Working run while the task stays New'),
      );
      assert.ok(start);
      for (const term of [
        'expectedRevision',
        'taskRevision',
        'status: "InProgress"',
        'Read the task again',
        'run.resume',
        'locks',
      ]) {
        assert.ok(start.includes(term), 'Missing claimed-task start guidance: ' + term);
      }
    }
    if (topic === 'checklist') {
      const guidance = result.structuredContent.data.steps.join(' ');
      for (const term of [
        'agentRuns',
        'affectedCollections',
        'itemId',
        'tasker_retry_command',
        'tasker_edit_tasks',
      ]) {
        assert.ok(guidance.includes(term), 'Missing public checklist guidance: ' + term);
      }
    }
  }
  for (const kind of [
    'protocol.publish',
    'project.configureInstructions',
    'task.create',
    'task.update',
    'task.lock',
    'task.unlock',
    'run.lock',
    'run.unlock',
    'task.pause',
    'task.resume',
    'run.pause',
    'run.resume',
    'checklist.create',
    'checklist.update',
    'checklist.move',
    'checklist.remove',
    'run.checklist',
  ]) {
    const help = await client.callTool({ name: 'tasker_command_help', arguments: { kind } });
    assert.notEqual(help.isError, true);
    assert.deepEqual(help.structuredContent.data, commandHelp({ kind }));
  }
  const invalidPatch = await client.callTool({
    name: 'tasker_prepare_command',
    arguments: {
      scope: 'project:demo',
      epoch: 'current-epoch',
      id: crypto.randomUUID(),
      kind: 'run.patch',
      expectedRevision: '3',
      data: { taskRevision: '8', patch: { status: 'Completed' } },
    },
  });
  assert.equal(invalidPatch.isError, true);
  const { error } = invalidPatch.structuredContent;
  assert.equal(error.code, 'invalid_arguments');
  assert.equal(error.execution, 'not_started');
  assert.match(error.remediation, /tasker_command_help/);
  assert.equal(diagnostics, '');
  assert.deepEqual(await readdir(root), ['runtime']);
});

test('find a phase by project tag ID without treating title lookup as a tag filter', () => {
  const read = tools.find((tool) => tool.name === 'tasker_read_tasks');
  const search = tools.find((tool) => tool.name === 'tasker_task_search');
  for (const collection of ['tasks', 'tags']) {
    assert.ok(read.inputSchema.properties.collection.enum.includes(collection));
  }
  assert.ok(!('tags' in search.inputSchema.properties || 'tag' in search.inputSchema.properties));
  const plan = workflow({ topic: 'planning' }).steps.join(' ');
  assert.match(plan, /tasker_read_tasks.*data\.tags/);
  assert.match(plan, /tasker_task_search.*tag filter/);
});

test('the planning skill offers a read-only plan from the skill picker', async () => {
  const menu = await readFile(
    new URL('../skills/geniustasker-planning/agents/openai.yaml', import.meta.url),
    'utf8',
  );
  assert.match(menu, /short_description:.*[Gg]roup.*tasks/);
  assert.match(menu, /default_prompt:.*\$geniustasker-planning.*existing tickets.*without editing/);
  assert.match(menu, /default_prompt:.*together.*parallel.*decision/);
});

test('the plugin offers a phased plan without requiring feature names or edits', async () => {
  const plugin = JSON.parse(await readFile(new URL('../plugin.json', import.meta.url), 'utf8'));
  const prompts = plugin.extensions['com.openai'].interface.defaultPrompt;
  const plan = prompts.find((prompt) => /preview.*final release/i.test(prompt));
  assert.ok(plan);
  assert.match(plan, /existing tickets.*plan.*sign-off.*unchanged/i);
  assert.doesNotMatch(plan, /tags|dependencies|checklists/i);
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /docs\/PLANNING.md#plan-a-release-in-two-phases/);
});

test('grouping a personal view preserves tickets, shared settings and unique totals', () => {
  const plan = workflow({ topic: 'planning' }).steps.join(' ');
  assert.match(plan, /View settings.*Group by.*Tag.*Assignee/);
  assert.match(plan, /on this device/i);
  assert.match(plan, /count.*ticket ID.*once/i);
  const permissions = ['tasks:read'];
  const collections = [
    { id: 'tasks', fields: ['tags', 'owner'] },
    { id: 'tags', fields: ['name'] },
  ];
  const result = withFeedbackDiscovery({ permissions, collections, commands: [] });
  assert.match(result.taskPlanning.suggestions.tags, /Group by/);
  assert.match(result.ticketAlerts.purposes, /deadlines.*ticket_comments.*ticket_updates/);
  assert.match(result.ticketAlerts.follow, /cannot change/);
  const allowed = withFeedbackDiscovery({
    permissions: [...permissions, 'tasks:follow'],
    collections,
    commands: [{ kind: 'task.follow' }],
  });
  assert.match(allowed.ticketAlerts.follow, /sign-off or blocker.*only on request/i);
  assert.match(allowed.ticketAlerts.follow, /following/);
});

test('planning suggestions depend on readable collections and fields, never on a write promise', () => {
  const permissions = ['tasks:read'];
  const tasks = { id: 'tasks', fields: ['tags', 'dependencies', 'enableDueDate', 'dueDate'] };
  const tags = { id: 'tags', fields: ['name'] };
  const checklist = { id: 'checklist' };
  const snapshot = {
    permissions,
    collections: [tasks, tags, checklist],
    writesAvailable: false,
    commands: [],
  };
  const result = withFeedbackDiscovery(snapshot);
  const hints = result.taskPlanning;
  assert.equal(workflow({ topic: hints.workflowTopic }).topic, 'planning');
  assert.deepEqual(Object.keys(hints.suggestions).sort(), [
    'checklist',
    'dependencies',
    'dueDate',
    'tags',
  ]);
  assert.deepEqual(result.commands, []);
  assert.equal(result.writesAvailable, false);
  assert.equal(result.ticketAlerts.workflowTopic, 'projects');
  assert.equal(snapshot.taskPlanning, undefined);
  for (const change of [
    { permissions: ['tasks:write'] },
    { collections: [{ id: 'memory' }] },
    { collections: [tags, checklist] },
    { collections: [{ id: 'tasks', fields: ['tags', 'dueDate'] }] },
    { collections: [{ id: 'tasks' }, tags] },
    { collections: undefined },
  ]) {
    assert.equal(withFeedbackDiscovery({ ...snapshot, ...change }).taskPlanning, undefined);
  }
  const short = withFeedbackDiscovery({ ...snapshot, collections: [tasks] });
  assert.deepEqual(Object.keys(short.taskPlanning.suggestions).sort(), ['dependencies', 'dueDate']);
});

test('first mission checks both the read grant and the collections on this connection', () => {
  const permissions = ['projects:read', 'tasks:read'];
  for (const [ids, canListProjects, canReadTickets] of [
    [[], false, false],
    [['memory', 'pageIndex'], false, false],
    [['project'], true, false],
    [['tasks'], false, true],
    [['project', 'tasks'], true, true],
  ]) {
    const collections = ids.map((id) => ({ id }));
    const hints = withFeedbackDiscovery({ permissions, collections }).firstMission;
    assert.equal(hints.canListProjects, canListProjects, ids.join(', '));
    assert.equal(hints.canReadTickets, canReadTickets, ids.join(', '));
  }
  const limited = withFeedbackDiscovery({
    permissions: ['projects:read'],
    collections: [{ id: 'project' }, { id: 'tasks' }],
  }).firstMission;
  assert.equal(limited.canReadTickets, false);
});

test('first mission discovery uses the current grant and advertises only supported run commands', () => {
  const readOnly = withFeedbackDiscovery({
    permissions: ['tasks:read'],
    commands: [],
  }).firstMission;
  assert.equal(readOnly.canListProjects, false);
  assert.equal(readOnly.canReadTickets, true);
  assert.deepEqual(readOnly.runCommands, []);
  const partial = withFeedbackDiscovery({
    permissions: ['projects:read', 'tasks:read', 'tasks:write'],
    commands: [{ kind: 'run.claim' }, { kind: 'task.update' }, { kind: 'run.patch' }],
  }).firstMission;
  assert.deepEqual(partial.runCommands, ['run.claim', 'run.patch']);
  const guide = workflow({ topic: partial.workflowTopic });
  const instructions = guide.steps.join(' ');
  for (const operation of [
    'tasker_identity',
    'firstMission',
    'agentsEnabled',
    'expectedRevision',
    'data.taskRevision',
    'tasker_retry_command',
    'revision_conflict',
    'run.pause',
    'run.resume',
    'run.finish',
    'NeedsReview',
  ]) {
    assert.ok(instructions.includes(operation));
  }
});

test('common decisions have consistent guidance across local, hosted and command discovery', () => {
  const steps = (topic) => workflow({ topic }).steps.join(' ');
  assert.match(steps('collaboration'), /name or title alone.*next to null.*incomplete.*exact ID/);
  assert.match(
    steps('projects'),
    /revision conflict.*opt-out on reassignment require confirmation/,
  );
  assert.doesNotMatch(steps('projects'), /reread following. Stop if it matches/);
  assert.match(steps('project-work'), /Digits alone.*distinctive word.*bounded active task pages/);
  assert.match(steps('memory-reading'), /search.*image blocks.*full page by ID.*component stamps/);
  assert.match(
    steps('storage'),
    /comment has no attachment field.*both actions.*attachment receipt first.*recover only the comment/,
  );
  assert.match(
    commandHelp({ kind: 'comment.create' }).guidance.instruction,
    /both actions.*verify the attachment before commenting.*never requires reattaching/,
  );
  for (const surface of ['local', 'hosted']) {
    const guidance = assistantGuidance(surface);
    assert.match(
      guidance,
      /ticket file is separate.*both permissions.*recover only the failed step/,
    );
    assert.match(guidance, /Digits alone.*single miss cannot rule out a duplicate/);
  }
  assert.match(
    tools.find((t) => t.name === 'tasker_memory_tree').description,
    /scope alone.*editorial order.*outline=home/,
  );
  assert.match(
    tools.find((t) => t.name === 'tasker_task_search').description,
    /Digits alone.*distinctive word/,
  );
});
