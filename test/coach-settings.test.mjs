import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { main, help } from '../src/cli.mjs';
import { readCoachSettings, validateCoachChange } from '../src/coach-settings.mjs';
import { CommandJournal } from '../src/commands.mjs';
import { connectLocalMcp } from './fixtures/local-mcp.mjs';
import { fixture } from './helpers.mjs';

const settings = {
  epoch: 'edition',
  preferences: {
    id: 'preferences',
    revision: '7',
    enabled: false,
    tone: 'extreme',
    toneRevision: 0,
    showPositiveMoments: true,
  },
  portrait: { revision: '18', portrait: 'defaut' },
};
const change = (fields) => ({
  operationId: randomUUID(),
  issuedAt: Date.now(),
  epoch: settings.epoch,
  expectedRevision: settings.preferences.revision,
  ...fields,
});
const positive = () => change({ id: 'preferences', setting: 'showPositiveMoments', value: false });

test('CLI reads personal Coach settings without a query and applies one requested change', async (t) => {
  const calls = [];
  const input = positive();
  const f = await fixture(t, async (url, init) => {
    calls.push([url.pathname, url.search, init.method, init.body && JSON.parse(init.body)]);
    return Response.json(
      init.method === 'GET' ? settings : { operationId: input.operationId, revision: '8' },
    );
  });
  const run = async (...args) => {
    let stdout = '';
    let stderr = '';
    const rc = await main(
      ['coach', ...args, '--origin', f.transport.origin, '--allow-local', '--json'],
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
  assert.deepEqual(help().commands['coach settings'].options, []);
  assert.deepEqual(help().commands['coach update'].options, ['file']);
  assert.deepEqual(await run('settings'), settings);
  const file = join(f.directory, 'requested-change.json');
  await writeFile(file, JSON.stringify(input));
  assert.equal((await run('update', '--file', file)).receipt.revision, '8');
  assert.deepEqual(calls, [
    ['/api/agents/v1/coach/settings', '', 'GET', undefined],
    ['/api/agents/v1/coach/settings', '', 'POST', input],
  ]);
});

test('MCP reads the connected account and keeps tone and portrait revisions separate', async (t) => {
  const calls = [];
  const f = await fixture(t, async (url, init) => {
    if (init.method === 'GET') {
      return Response.json(settings);
    }
    const input = JSON.parse(init.body);
    calls.push(input);
    return Response.json({ operationId: input.operationId, revision: String(20 + calls.length) });
  });
  const client = await connectLocalMcp(t, f.client);
  const read = await client.callTool({ name: 'tasker_coach_settings', arguments: {} });
  assert.deepEqual(read.structuredContent.data, settings);
  const tone = change({
    id: 'preferences',
    setting: 'tone',
    value: 'direct',
    expectedToneRevision: 0,
  });
  const portrait = change({ setting: 'portrait', value: 'nature', expectedRevision: '18' });
  for (const input of [tone, portrait]) {
    const result = await client.callTool({ name: 'tasker_coach_update', arguments: input });
    assert.equal(result.structuredContent.data.receipt.operationId, input.operationId);
  }
  assert.deepEqual(calls, [tone, portrait]);
});

test('missing Coach sections remain absent and unsupported choices fail locally', async () => {
  assert.deepEqual(await readCoachSettings({ get: async () => ({ epoch: 'edition' }) }), {
    epoch: 'edition',
  });
  for (const fields of [
    { scope: 'project:atelier' },
    { userId: 'other' },
    { setting: 'enabled', value: true },
    { setting: 'tone', value: 'extreme', expectedToneRevision: 0 },
    { setting: 'tone', value: 'firm' },
    { setting: 'portrait', value: 'sobre' },
    { expectedToneRevision: 1 },
    { expectedRevision: '0' },
    { issuedAt: 0 },
  ]) {
    assert.throws(() => validateCoachChange({ ...positive(), ...fields }), {
      code: 'invalid_arguments',
    });
  }
});

test('Coach recovery replays the original request and reports changed settings without retrying', async (t) => {
  const calls = [];
  const f = await fixture(t, async (_, init) => {
    calls.push(JSON.parse(init.body));
    if (calls.length === 1) {
      throw new Error('Lost confirmation');
    }
    if (calls.length === 2) {
      return Response.json({ operationId: calls[0].operationId, revision: '8' });
    }
    return Response.json({ error: { code: 'coach_settings_changed' } }, { status: 409 });
  });
  const journal = new CommandJournal(f.client);
  const input = positive();
  await assert.rejects(journal.updateCoach(input), { code: 'network_unavailable' });
  assert.deepEqual((await journal.inspect(input.operationId)).request, input);
  assert.equal((await journal.retry(input.operationId)).source, 'server');
  assert.equal((await journal.retry(input.operationId)).source, 'local_receipt');
  assert.deepEqual(calls, [input, input]);
  await assert.rejects(journal.updateCoach(positive()), (error) => {
    assert.equal(error.code, 'coach_settings_changed');
    assert.match(error.remediation, /Reread personal Coach settings/);
    return true;
  });
  assert.equal(calls.length, 3);
});
