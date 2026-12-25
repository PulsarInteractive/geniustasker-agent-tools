import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv';
import catalog from '../src/command-catalog.mjs';
import workflows from '../remote/workflows.json' with { type: 'json' };
import tools from '../remote/tool-catalog.json' with { type: 'json' };
import { commandHelp, validateCommand } from '../src/commands.mjs';
import { main } from '../src/cli.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';

const guidance = (kind) => commandHelp({ kind }).guidance;

test('one result, an independent handoff and a check use distinct command shapes', () => {
  const data = (kind) => guidance(kind).exampleData;
  const exportTask = data('task.create');
  const badgeTask = data('ticket.create');
  const check = data('checklist.create');
  for (const kind of ['task.create', 'task.update', 'checklist.create']) {
    const validate = new Ajv({ strict: true }).compile(commandHelp({ kind }).dataSchema);
    assert.ok(validate(data(kind)), JSON.stringify(validate.errors));
  }
  assert.ok(exportTask.description && exportTask.owner && exportTask.estimateDays > 0);
  assert.equal(exportTask.importance, 'Important');
  assert.ok(exportTask.importanceReason);
  assert.equal(exportTask.dueDate, undefined);
  assert.equal(exportTask.completionDelivery, undefined);
  assert.equal(badgeTask.details.title, badgeTask.title);
  assert.ok(badgeTask.details.description && badgeTask.details.estimateDays > 0);
  assert.deepEqual(badgeTask.details.dependencies, ['export-ticket-id']);
  assert.equal(badgeTask.planning.changeOwner, true);
  assert.equal(exportTask.owner, 'registration-user-id');
  assert.equal(badgeTask.planning.owner, 'print-user-id');
  for (const kind of ['ticket.create', 'ticket.plan', 'task.create', 'task.update']) {
    const text = guidance(kind).instruction;
    assert.match(text, /userId/, kind);
    assert.doesNotMatch(text, /approved member ID/i, kind);
    if (kind.startsWith('ticket.')) {
      assert.match(text, /Details/, kind);
      assert.match(text, /Basic/, kind);
    }
  }
  assert.match(guidance('checklist.create').instruction, /UUID/);
  assert.match(guidance('checklist.create').instruction, /run\.checklist/);
  assert.match(guidance('comment.create').instruction, /mentions.*userId/);
  assert.match(guidance('approval.request').instruction, /approver.*userId/);
  assert.deepEqual(Object.keys(check).sort(), ['task', 'title']);
  assert.ok(data('task.update').dependencies.includes('export-ticket-id'));
  assert.match(guidance('ticket.plan').instruction, /task\.update.*dependencies/);
  assert.match(guidance('task.update').instruction, /preserve.*prerequisite/i);
});

test('every command has concise guidance for a real workflow and public tools', () => {
  const names = new Set(tools.map((t) => t.name));
  for (const kind of Object.keys(catalog.commands)) {
    const hint = guidance(kind);
    assert.ok(hint, kind);
    assert.ok(Object.hasOwn(workflows.topics, hint.workflow), kind);
    assert.ok(hint.instruction.length >= 32, kind);
    assert.ok(Buffer.byteLength(JSON.stringify(hint)) <= 1152, kind);
    for (const tool of hint.instruction.match(/tasker_[a-z_]+/g) ?? []) {
      assert.ok(names.has(tool), tool);
    }
    assert.doesNotMatch(JSON.stringify(hint), /x-web-core-|\$private|https?:\/\//);
    assert.match(hint.recovery, /uncertain.*same.*conflict.*reread/i);
  }
  assert.throws(() => commandHelp({ kind: 'constructor' }), { code: 'invalid_arguments' });
});

test('each example uses real command data keys, no operation ID and a matching target', () => {
  for (const [kind, definition] of Object.entries(catalog.commands)) {
    const data = guidance(kind).exampleData;
    if (!data) {
      continue;
    }
    for (const key of Object.keys(data)) {
      assert.ok(definition.fields.includes(key), kind + ' ' + key);
    }
    const id = '00000000-0000-4000-8000-000000000022';
    const prefix = kind.startsWith('memory.') ? 'memory:' : 'project:';
    validateCommand({
      kind,
      id,
      scope: prefix + id,
      epoch: id,
      expectedRevision: definition.create ? null : '2',
      data,
      operationId: '00000000-0000-4000-8000-000000000033',
      issuedAt: 1,
    });
  }
  const ticket = guidance('ticket.create').exampleData;
  assert.equal(ticket.details.title, ticket.title);
  assert.equal(ticket.details.expectedDocumentVersion, 0);
  assert.ok(Number.isInteger(guidance('ticket.plan').exampleData.changes[0].expectedVersion));
  assert.ok(guidance('task.report').exampleData.nextSteps);
  const brief = guidance('ticket.brief.save');
  assert.match(brief.instruction, /documents.*taskId/);
  assert.match(brief.instruction, /expectedRevision/);
  assert.match(brief.instruction, /taskRevision/);
  assert.match(brief.instruction, /checklist/);
  assert.equal(typeof brief.exampleData.taskRevision, 'string');
  for (const delta of [brief.exampleData.content, ticket.details.documentContent]) {
    const parsed = JSON.parse(delta);
    assert.ok(parsed[0].insert.endsWith('\n'));
  }
  assert.match(guidance('document.update').instruction, /projectDocuments/);
  assert.match(guidance('comment.update').instruction, /profile/);
  assert.match(guidance('checklist.move').instruction, /neighborRevision/);
});

test('Documentation keeps shared pages separate from drafts, project folders and permanent erasure', () => {
  for (const kind of ['memory.page.create', 'memory.page.update']) {
    const hint = guidance(kind);
    assert.match(hint.instruction, /tasker_memory_edit_draft/);
    const block = hint.exampleData.blocks[0];
    assert.ok(block.id && block.kind === 'markdown' && block.text);
  }
  const update = guidance('memory.page.update');
  update.exampleData.blocks[0].text = 'Modified by one consumer';
  assert.notDeepEqual(update, guidance('memory.page.update'));
  assert.match(guidance('memory.page.delete').instruction, /retire.*history/i);
  assert.match(guidance('memory.page.delete').instruction, /folder/);
  assert.match(guidance('folder.create').instruction, /directory/);
});

test('CLI and local MCP explain complex writes offline without preparing one', async (t) => {
  const offline = { accessToken: () => assert.fail('Command help must not authenticate') };
  const mcp = await connectLocalMcp(t, offline);
  for (const kind of [
    'task.create',
    'task.update',
    'ticket.create',
    'checklist.create',
    'ticket.brief.save',
    'ticket.plan',
    'task.report',
    'checklist.move',
    'memory.page.update',
    'memory.page.delete',
  ]) {
    let stdout = '',
      stderr = '';
    const status = await main(['commands', 'describe', '--kind', kind, '--json'], {
      client: offline,
      stdout: {
        write: (chunk) => {
          stdout += chunk;
        },
      },
      stderr: {
        write: (chunk) => {
          stderr += chunk;
        },
      },
    });
    assert.equal(status, 0, stderr);
    const result = await mcp.callTool({ name: 'tasker_command_help', arguments: { kind } });
    assert.notEqual(result.isError, true, kind);
    const cli = JSON.parse(stdout).data;
    assert.ok(cli.guidance, kind);
    assert.deepEqual(result.structuredContent.data, cli);
  }
});
