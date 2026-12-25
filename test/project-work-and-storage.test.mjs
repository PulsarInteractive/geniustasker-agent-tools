import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { assistantGuidance } from '../src/assistant-guidance.mjs';
import { CommandJournal, commandHelp } from '../src/commands.mjs';
import { workflow } from '../src/workflows.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { fixture } from './helpers.mjs';

const scope = 'project:atelier';

test('the first workflow distinguishes short checks, blocked handoffs and lasting knowledge', async (t) => {
  const client = await connectLocalMcp(t, {});
  const guide = (topic) => read(client, 'tasker_workflow', { topic });
  const { examples } = await guide('project-work');
  for (const startup of [client.getInstructions(), assistantGuidance('hosted')]) {
    assert.match(startup, /checklist.*dependencies/);
    assert.match(startup, /planning.*estimateDays/);
  }
  assert.ok(examples.some(({ action }) => /one ticket.*checklist/i.test(action)));
  assert.ok(examples.some(({ action }) => /dependencies.*independent/i.test(action)));
  const plan = (await guide('planning')).steps.join(' ');
  for (const field of [
    'estimateDays',
    'importanceReason',
    'enableDueDate',
    'dueDate',
    'completionDelivery',
    'contentReferences',
    'planning.changeOwner',
    'details.dependencies',
  ]) {
    assert.ok(plan.includes(field), field);
  }
  assert.match(plan, /human.*silent.*request/i);
  assert.match(plan, /tasker_read_projects.*members.*userId.*membership row/);
  assert.match(plan, /Basic.*task\.create.*task\.update.*current.*revision/);
  assert.match(plan, /Details.*planning\.changeOwner.*planning\.owner/);
  const checklist = (await guide('checklist')).steps.join(' ');
  assert.match(checklist, /capabilities/);
  assert.match(checklist, /run\.checklist.*itemRevision/);
  const content = (await guide('memory')).steps.join(' ');
  assert.match(content, /ticket\.brief\.save/);
  assert.match(content, /projectDocuments/);
  assert.match(content, /memory-editorial/);
});

async function read(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, JSON.stringify(result.content));
  return result.structuredContent.data;
}

test('ChatGPT and local agents start with the same conditional, read-first workflow', async (t) => {
  const client = await connectLocalMcp(t, {});
  const project = await read(client, 'tasker_workflow', { topic: 'project-work' });
  const storage = await read(client, 'tasker_workflow', { topic: 'storage' });
  assert.deepEqual(project, workflow({ topic: 'project-work' }));
  assert.deepEqual(storage, workflow({ topic: 'storage' }));
  for (const instructions of [client.getInstructions(), assistantGuidance('hosted')]) {
    assert.ok(instructions.startsWith(project.summary));
    assert.ok(instructions.includes(storage.summary));
    assert.match(instructions, /text.only.+tasker_prepare_message/i);
    assert.match(instructions, /never send (the |a )?caption alone/i);
    assert.match(instructions, /open received (files|attachments) in the app/i);
  }
  assert.match(project.summary, /GeniusTasker first.*when requested or clearly connected/);
  assert.match(project.summary, /opt-outs.*unrelated.*read-only/i);
  assert.match(project.summary, /scoped tickets.*Documentation.*before answering/);
  assert.match(
    project.summary,
    /only with user authorization.*refresh.*verified link or exact ID.*next action/i,
  );
  const steps = project.steps.join(' ');
  assert.match(steps, /plan proposals.*stay read-only/i);
  assert.match(steps, /same account.*exact ID.*blockers.*next steps/);
  assert.match(steps, /never invent links/i);
  assert.match(
    workflow({ topic: 'planning' }).steps.join(' '),
    /proposals read-only until the user authorizes/i,
  );
  assert.match(
    storage.summary,
    /quota_exceeded.*account_data \(space owner\).*media_storage \(file owner\)/,
  );
  assert.match(storage.summary, /confirmed Free owner.*Starter once if offered and adequate/);
  const limits = storage.steps.join(' ');
  assert.match(
    limits,
    /review_starter_storage.*error\.remediation.*quota_exceeded.*error\.quota.*account_data or media_storage/,
  );
  assert.match(limits, /review_usage.*stale result.*neutral/);
  assert.match(limits, /Manage account storage.*Account data.*Media and files.*Current plan/);
  assert.match(limits, /tier.*unclear.*without suggesting a purchase/);
  assert.match(limits, /someone else pays.*without contacting them.*collaborator/);
  assert.match(limits, /Respect a decline.*change a plan or remove anything/);
  assert.match(limits, /agent_write_rate_limited.*request_too_large.*count limit.*None alone/);
});

test('public skills agree on scoped project work and keep user authorization separate from access', async () => {
  const skill = async (suffix = '') =>
    readFile(new URL('../skills/geniustasker' + suffix + '/SKILL.md', import.meta.url), 'utf8');
  for (const name of ['', '-planning', '-documentation', '-memory', '-feedback', '-media']) {
    const text = await skill(name);
    assert.ok(text.includes('project-work'), name);
    assert.doesNotMatch(
      text,
      /track (?:it|the deliverable) by default|includes routine ticket tracking/i,
    );
  }
  assert.match(
    await skill(),
    /write access or a request to implement code alone never authorizes tracking/i,
  );
  const planning = await skill('-planning');
  for (const field of [
    'dependencies',
    'estimateDays',
    'importanceReason',
    'enableDueDate',
    'contentReferences',
    'completionDelivery',
  ]) {
    assert.ok(planning.includes('`' + field + '`'), field);
  }
  assert.match(planning, /checklist[\s\S]*with a dependency[\s\S]*without a dependency/i);
  assert.match(
    await skill('-memory'),
    /ticket\.brief\.save[\s\S]*projectDocuments[\s\S]*memory-editorial/,
  );
  assert.match(await skill('-documentation'), /never authorizes exporting a space/);
  assert.match(
    await skill('-media'),
    /connected user’s .plan. cannot establish a different\s+owner’s tier/,
  );
  assert.doesNotMatch(
    JSON.stringify(workflow({ topic: 'project-work' })),
    /track .*?by default|without asking for a separate instruction/i,
  );
});

test('a scoped duplicate check can cross an empty page and refresh the returned ID without a write', async (t) => {
  const calls = [];
  const id = 'ticket-a';
  const query = { scope, q: 'Réviser' };
  const ticket = { id, taskNumber: 9, title: 'Réviser le devis', taskId: null, state: 'New' };
  let revision = '7';
  const client = await connectLocalMcp(t, {
    get: async (route, input) => {
      calls.push([route, input]);
      if (route === 'tasks/search') {
        return {
          scope,
          type: 'task',
          archive: false,
          items: input.after ? [ticket] : [],
          next: input.after ? null : 'second',
        };
      }
      if (route === 'resources') {
        return {
          scope,
          epoch: 'current',
          items: [{ id, revision, data: { title: ticket.title } }],
        };
      }
      throw Error('Unexpected read');
    },
    invalidateReads: () => calls.push(['write']),
  });
  const first = await read(client, 'tasker_task_search', query);
  assert.deepEqual(first.items, []);
  const second = await read(client, 'tasker_task_search', { ...query, after: first.next });
  assert.equal(second.items[0].taskNumber, 9);
  const selection = { scope, collection: 'tasks', id: second.items[0].id };
  assert.equal((await read(client, 'tasker_read_tasks', selection)).items[0].revision, '7');
  revision = '8';
  assert.equal((await read(client, 'tasker_read_tasks', selection)).items[0].revision, '8');
  assert.deepEqual(calls, [
    ['tasks/search', query],
    ['tasks/search', { ...query, after: 'second' }],
    ['resources', selection],
    ['resources', selection],
  ]);
});

test('a refused ticket save preserves the exact draft and separates owner storage, count, size and rate limits', async (t) => {
  const attempts = [];
  let refusal;
  let tier = 'Free';
  const f = await fixture(t, async (url, init) => {
    if (url.pathname.endsWith('/me')) {
      return Response.json({ actor: { ownerId: 'contributor' }, rateLimits: { tier } });
    }
    if (!url.pathname.endsWith('/commands') || init.method !== 'POST') {
      throw Error('Unexpected route');
    }
    attempts.push(JSON.parse(init.body));
    const { status, ...error } = refusal;
    return Response.json(
      { error: { ...error, execution: 'not_started', ownerId: 'private', used: 42, limit: 100 } },
      { status },
    );
  });
  const client = await connectLocalMcp(t, f.client);
  for (const value of ['Free', 'Starter', 'Pro', 'future', null]) {
    tier = value;
    const identity = await read(client, 'tasker_identity');
    assert.equal(identity.plan, value === 'future' ? 'Unknown' : (value ?? undefined));
    assert.equal(identity.rateLimits, undefined);
  }
  const journal = new CommandJournal(f.client);
  const kind = 'ticket.create';
  const data = commandHelp({ kind }).guidance.exampleData;
  const advice = 'review_starter_storage';
  for (const [status, code, quota, expected, remediation] of [
    [409, 'quota_exceeded', 'account_data', 'account_data', advice],
    [409, 'quota_exceeded', 'media_storage', 'media_storage', advice],
    [409, 'quota_exceeded', 'account_data', 'account_data'],
    [409, 'quota_exceeded', 'media_storage', 'media_storage'],
    [409, 'quota_exceeded', 'project_count', 'project_count'],
    [409, 'quota_exceeded', 'unrecognized', undefined],
    [409, 'quota_exceeded', undefined, undefined],
    [413, 'request_too_large', 'media_storage', undefined],
    [429, 'agent_write_rate_limited', 'account_data', undefined],
    [403, 'scope_denied', 'account_data', undefined],
  ]) {
    refusal = { status, code, quota, remediation: remediation ?? 'review_usage' };
    const before = attempts.length;
    const { request } = await read(client, 'tasker_prepare_command', {
      kind,
      scope,
      id: randomUUID(),
      epoch: 'current',
      expectedRevision: null,
      data,
    });
    assert.equal(attempts.length, before);
    const operationId = request.operationId;
    const result = await client.callTool({
      name: 'tasker_retry_command',
      arguments: { operationId },
    });
    assert.equal(result.isError, true);
    const { error } = result.structuredContent;
    assert.equal(error.code, code);
    assert.equal(error.quota, expected);
    assert.equal(error.operationId, operationId);
    assert.equal(error.remediation, refusal.remediation);
    assert.equal(error.execution, 'not_started');
    for (const field of ['ownerId', 'used', 'limit', 'plan']) {
      assert.ok(!Object.hasOwn(error, field), field);
    }
    const saved = await journal.inspect(operationId);
    assert.deepEqual(saved.request, request);
    assert.equal(saved.receipt, undefined);
    assert.equal(saved.error.remediation, refusal.remediation);
    assert.equal(saved.error.quota, expected);
    assert.equal(attempts.length, before + 1);
    assert.deepEqual(attempts.at(-1), request);
  }
});
