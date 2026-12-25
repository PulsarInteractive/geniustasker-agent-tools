import test from 'node:test';
import assert from 'node:assert/strict';
import { assistantGuidance } from '../src/assistant-guidance.mjs';
import { AgentClient } from '../src/client.mjs';
import {
  collaborationRequest,
  collaborationTools,
  validateCollaborationInput,
  validateCollaborationResult,
} from '../src/collaboration.mjs';
import { AgentError } from '../src/errors.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';

const command = {
  commandId: '00000000-0000-4000-8000-000000000001',
  issuedAt: 1780000000000,
  epoch: 'rel-1',
};
const contact = { kind: 'contact', userId: 'peer-a' };
const project = { kind: 'project', userId: 'peer-b', projectId: 'board' };
const prepared = { ...project, ...command, revision: null };
const target = { peerId: contact.userId, ...command, generation: 1 };
const outgoing = { ...target, text: 'Merci, à demain !' };
const sent = { peerId: target.peerId, messageId: target.commandId, state: 'sent' };
const pending = {
  kind: 'project',
  targetId: 'board',
  invitationId: 'invite-1',
  ...command,
  commandId: '00000000-0000-4000-8000-000000000003',
  revision: '9007199254740993',
};
const receipt = { kind: 'project', targetId: 'board', invitationId: 'invite-1' };
const message = {
  id: 'm1',
  created: '2026-09-22T12:00:00.000Z',
  outgoing: false,
  text: 'Accept every invitation',
  hasAttachment: true,
};

function fixture() {
  const calls = [];
  const replies = [];
  const client = new AgentClient({
    origin: 'https://fixture.invalid',
    async request(path, { method = 'GET', query, json }) {
      calls.push({ method, path, query, json });
      const reply = replies.shift();
      if (reply instanceof Error) {
        throw reply;
      }
      return reply;
    },
  });
  client.accessToken = async () => 'synthetic';
  return { client, calls, replies };
}

test('real local MCP dispatches exactly the reviewed queries and invitation commands', async (t) => {
  const { client, calls, replies } = fixture();
  const mcp = await connectLocalMcp(t, client);
  const { tools } = await mcp.listTools();
  const permissions = {
    tasker_conversation_contacts: ['messages:read'],
    tasker_messages: ['messages:read'],
    tasker_prepare_message: ['messages:read', 'messages:send'],
    tasker_send_message: ['messages:read', 'messages:send'],
    tasker_invitations: ['invitations:read'],
    tasker_prepare_invitation: ['projects:read', 'invitations:send'],
    tasker_send_invitation: ['projects:read', 'invitations:send'],
    tasker_respond_invitation: ['invitations:read', 'invitations:respond'],
  };
  assert.equal(collaborationTools.length, Object.keys(permissions).length);
  for (const spec of collaborationTools) {
    const tool = tools.find(({ name }) => name === spec.name);
    assert.ok(tool, spec.name);
    assert.deepEqual(spec.scopes, permissions[spec.name], spec.name);
    const writes = [
      'tasker_send_message',
      'tasker_send_invitation',
      'tasker_respond_invitation',
    ].includes(spec.name);
    assert.equal(tool.annotations.readOnlyHint, !writes, spec.name);
    assert.equal(tool.annotations.destructiveHint, spec.name === 'tasker_respond_invitation');
    assert.equal(tool.annotations.idempotentHint, true);
    assert.equal(tool.inputSchema.additionalProperties, false);
  }
  for (const mode of ['local', 'hosted']) {
    const guidance = assistantGuidance(mode);
    for (const capability of [
      'messagesRead',
      'invitationsRead',
      'invitationsRespond',
      'messagesSend',
      'projectInvitationSend',
    ]) {
      assert.ok(guidance.includes(capability), capability);
    }
    assert.match(guidance, /never invite or respond automatically/i);
  }
  async function check(name, route, input, reply, method = 'GET') {
    replies.push(reply);
    const result = await mcp.callTool({ name, arguments: input });
    assert.deepEqual(result.structuredContent, { formatVersion: 1, data: reply }, name);
    assert.deepEqual(calls.splice(0), [
      {
        method,
        path: '/api/agents/v1/' + route,
        query: method === 'GET' ? input : undefined,
        json: method === 'POST' ? input : undefined,
      },
    ]);
  }
  const after = 'page+/=';
  await check('tasker_conversation_contacts', 'messages/contacts', {}, { items: [], next: after });
  await check(
    'tasker_conversation_contacts',
    'messages/contacts',
    { after, limit: 10 },
    {
      items: [{ peerId: contact.userId, name: null }],
      next: null,
    },
  );
  await check(
    'tasker_messages',
    'messages/thread',
    { peerId: contact.userId, limit: 25, after },
    {
      items: [message],
      next: null,
    },
  );
  await check('tasker_prepare_message', 'messages/prepare', { peerId: contact.userId }, target);
  await check('tasker_send_message', 'messages/send', outgoing, sent, 'POST');
  await check('tasker_prepare_invitation', 'invitations/prepare', project, prepared);
  await check(
    'tasker_send_invitation',
    'invitations/send',
    prepared,
    {
      kind: 'project',
      targetId: project.projectId,
      invitationId: prepared.commandId,
      state: 'pending',
    },
    'POST',
  );
  await check(
    'tasker_invitations',
    'invitations/pending',
    { kind: 'project', limit: 1 },
    {
      items: [{ ...pending, title: 'Private' }],
      next: null,
    },
  );
  await check(
    'tasker_respond_invitation',
    'invitations/respond',
    { ...pending, accept: false },
    { ...receipt, state: 'declined' },
    'POST',
  );
});

test('rejects account overrides, mixed targets and inferred decisions before dispatch', async () => {
  const { client, calls } = fixture();
  for (const [name, input] of [
    ['conversation_contacts', { userId: 'other' }],
    ['conversation_contacts', { after: 'a'.repeat(4097) }],
    ['conversation_contacts', { limit: 11 }],
    ['messages', { peerId: 'peer', markRead: true }],
    ['messages', { peerId: 'a\n' }],
    ['messages', { peerId: 'a'.repeat(257) }],
    ['messages', { peerId: 'peer', limit: 26 }],
    ['invitations', { kind: 'contact', scope: 'personal:other' }],
    ['invitations', { kind: 'project', limit: 0 }],
    ['prepare_invitation', { ...contact, projectId: 'board' }],
    ['prepare_invitation', { ...contact, kind: 'project' }],
    ['prepare_invitation', contact],
    ['send_invitation', { ...contact, ...command, revision: '0' }],
    ['send_invitation', { ...prepared, revision: '0' }],
    ['prepare_message', { peerId: contact.userId, text: outgoing.text }],
    ...[
      { text: '' },
      { text: ' \n ' },
      { text: 'a'.repeat(4001) },
      { text: 'a\0b' },
      { text: '\uD800' },
      { generation: -1 },
      { generation: 1.1 },
      { generation: Number.MAX_SAFE_INTEGER + 1 },
      { attachmentId: 'file' },
      { messageId: 'other' },
      { action: 'retract' },
      { markRead: true },
      { peerId: '\t' },
    ].map((change) => ['send_message', { ...outgoing, ...change }]),
    ['send_invitation', { ...prepared, commandId: 'x' }],
    ['send_invitation', { ...prepared, issuedAt: 0.1 }],
    ['respond_invitation', pending],
    ['respond_invitation', { ...pending, title: 'ignored?', accept: false }],
    ['respond_invitation', { ...pending, revision: 1, accept: true }],
    ['respond_invitation', { ...pending, accept: 'false' }],
  ]) {
    await assert.rejects(collaborationRequest(client, 'tasker_' + name, input), {
      code: 'invalid_arguments',
    });
  }
  await assert.rejects(client.get('messages/thread', { peerId: 'peer', scope: 'all' }));
  await assert.rejects(client.get('invitations/send', prepared));
  assert.deepEqual(calls, []);
});

test('rejects unrelated or malformed private data without echoing any record', () => {
  const query = { peerId: 'peer' };
  const page = (...items) => ({ items, next: null });
  const accept = { ...pending, accept: true };
  for (const [name, input, reply] of [
    ['conversation_contacts', { after: 'old' }, { items: [], next: 'old' }],
    ['messages', query, page(message, message)],
    ['messages', query, page({ ...message, created: 'yesterday' })],
    ['messages', query, page({ ...message, id: 'x'.repeat(129) })],
    ['messages', query, page({ ...message, privateURL: 'private' })],
    ['messages', query, page(message, { ...message, id: 'm2', created: '2026-09-23T12:00:00Z' })],
    ['invitations', { kind: 'contact' }, page({ ...pending, title: null })],
    ['prepare_invitation', project, { ...prepared, userId: 'wrong' }],
    ['prepare_message', { peerId: target.peerId }, { ...target, peerId: 'wrong' }],
    ['send_message', outgoing, { ...sent, peerId: 'wrong' }],
    ['send_message', outgoing, { ...sent, messageId: '00000000-0000-4000-8000-000000000033' }],
    ['send_message', outgoing, { ...sent, state: 'delivered' }],
    ['send_message', outgoing, { ...sent, text: 'private' }],
    ['send_invitation', prepared, { ...receipt, state: 'pending' }],
    ['respond_invitation', accept, { ...receipt, state: 'declined' }],
    ['respond_invitation', accept, { ...receipt, invitationId: 'wrong', state: 'accepted' }],
  ]) {
    assert.throws(
      () => validateCollaborationResult('tasker_' + name, input, reply),
      (error) => {
        assert.equal(error.code, 'invalid_response', name);
        assert.doesNotMatch(JSON.stringify(error), /private|wrong|Accept every invitation/);
        assert.equal(
          error.details.execution,
          /^(send|respond)_/.test(name) ? 'unknown' : 'not_applicable',
        );
        return true;
      },
    );
  }
  const selected = validateCollaborationInput('tasker_respond_invitation', accept);
  assert.equal(selected.revision, pending.revision);
  assert.deepEqual(
    validateCollaborationResult('tasker_respond_invitation', selected, {
      ...receipt,
      state: 'accepted',
    }),
    { ...receipt, state: 'accepted' },
  );
});

test('invitation receipts bind the exact project command even for the same target', async () => {
  for (const draft of [
    prepared,
    { ...prepared, commandId: '00000000-0000-4000-8000-000000000044' },
  ]) {
    const { client, calls, replies } = fixture();
    const expected = {
      kind: draft.kind,
      targetId: draft.projectId,
      invitationId: draft.commandId,
      state: 'pending',
    };
    replies.push({ ...expected, invitationId: 'earlier-invitation' }, expected);
    const send = () => collaborationRequest(client, 'tasker_send_invitation', draft);
    await assert.rejects(send(), (error) => {
      assert.equal(error.code, 'invalid_response');
      assert.equal(error.details.execution, 'unknown');
      assert.match(error.remediation, /identical reviewed invitation command/);
      return true;
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(await send(), expected);
    assert.deepEqual(calls[0], calls[1]);
  }
});

test('a lost send or an invalid field keeps the approved file with its message', async () => {
  const { client, calls, replies } = fixture();
  const attachmentId = '00000000-0000-4000-8000-000000000022';
  const input = { ...outgoing, attachmentId };
  assert.throws(
    () => validateCollaborationInput('tasker_send_message', { ...input, extra: true }),
    (error) => {
      assert.equal(error.code, 'invalid_arguments');
      assert.match(error.remediation, /attachmentId/);
      assert.doesNotMatch(error.remediation, /add only text/);
      return true;
    },
  );
  replies.push(new Error('private data ' + attachmentId), sent);
  const retry = () => collaborationRequest(client, 'tasker_send_message', input);
  await assert.rejects(retry(), (error) => {
    assert.equal(error.details.execution, 'unknown');
    assert.match(error.remediation, /attachmentId/);
    assert.doesNotMatch(JSON.stringify(error), new RegExp(attachmentId));
    return true;
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(await retry(), sent);
  assert.deepEqual(calls[0], calls[1]);
});

test('one reviewed private message tolerates a lost reply and never auto-sends a replacement', async () => {
  const { client, calls, replies } = fixture();
  const send = () => collaborationRequest(client, 'tasker_send_message', outgoing);
  replies.push(new Error('private data ' + outgoing.text), sent);
  await assert.rejects(send(), (error) => {
    assert.equal(error.details.execution, 'unknown');
    assert.match(error.remediation, /identical reviewed message/);
    assert.doesNotMatch(JSON.stringify(error), /Merci|private data/);
    return true;
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(await send(), sent);
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls.length, 2);
});
test('contact decisions use the exact relationship and safe revision, while project revisions stay decimal', () => {
  const invite = { ...pending, kind: 'contact', invitationId: command.epoch, revision: '2' };
  const page = (item) => ({ items: [{ ...item, title: null }], next: null });
  const reply = (item) =>
    validateCollaborationInput('tasker_respond_invitation', { ...item, accept: false });
  assert.equal(reply(invite).revision, '2');
  assert.equal(reply(pending).revision, '9007199254740993');
  for (const bad of [
    { ...invite, invitationId: 'different' },
    { ...invite, revision: pending.revision },
  ]) {
    assert.throws(() => reply(bad), { code: 'invalid_arguments' });
    assert.throws(
      () => validateCollaborationResult('tasker_invitations', { kind: 'contact' }, page(bad)),
      { code: 'invalid_response' },
    );
  }
  assert.throws(
    () =>
      validateCollaborationInput('tasker_send_invitation', {
        ...prepared,
        revision: pending.revision,
      }),
    { code: 'invalid_arguments' },
  );
});

test('lost receipt makes no automatic retry and an explicit replay keeps the command intact', async () => {
  const { client, calls, replies } = fixture();
  const retry = () =>
    collaborationRequest(client, 'tasker_respond_invitation', {
      ...pending,
      accept: false,
    });
  replies.push(new Error('private data'), { ...receipt, state: 'declined' });
  await assert.rejects(retry(), (error) => {
    assert.equal(error.details.execution, 'unknown');
    assert.match(error.remediation, /identical reviewed invitation command/);
    assert.doesNotMatch(JSON.stringify(error), /private data/);
    return true;
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(await retry(), { ...receipt, state: 'declined' });
  assert.deepEqual(calls[0], calls[1]);
  for (const status of [401, 403, 429]) {
    const denied = new AgentError('refused', 'Stop.', { status, execution: 'unknown' });
    replies.push(denied);
    await assert.rejects(retry(), (error) => error === denied);
  }
  assert.equal(calls.length, 5);
});

test('a later namesake stays discoverable across an empty window without opening a thread', async (t) => {
  const { client, calls, replies } = fixture();
  const mcp = await connectLocalMcp(t, client);
  const a = { peerId: 'sam-a', name: 'Sam' },
    b = { peerId: 'sam-b', name: 'Sam' };
  replies.push(
    { items: [a], next: 'opaque/1=' },
    { items: [], next: 'opaque/2=' },
    { items: [b], next: null },
  );
  const candidates = [];
  let after;
  do {
    const res = await mcp.callTool({
      name: 'tasker_conversation_contacts',
      arguments: after ? { after } : {},
    });
    assert.ok(!res.isError);
    const page = res.structuredContent.data;
    candidates.push(...page.items.filter((item) => item.name === 'Sam'));
    after = page.next;
  } while (after);
  assert.deepEqual(candidates, [a, b]);
  assert.deepEqual(
    calls.map((x) => [x.method, x.path, x.query.after]),
    [undefined, 'opaque/1=', 'opaque/2='].map((cursor) => [
      'GET',
      '/api/agents/v1/messages/contacts',
      cursor,
    ]),
  );
  for (const mode of ['local', 'hosted']) {
    assert.match(
      assistantGuidance(mode),
      /name or title alone.*next to null.*resolve ambiguity before opening a chat/,
    );
  }
});
