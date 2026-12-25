import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spaceCommands, spaceRequest } from '../src/space-components.mjs';
import { pageDraftRequest } from '../src/page-drafts.mjs';
import { readMemoryPages } from '../src/memory-read-pages.mjs';
import { compareMedia, MediaJournal } from '../src/media.mjs';
import { readFile } from 'node:fs/promises';
import tools from '../remote/tool-catalog.json' with { type: 'json' };

const scope = 'memory:studio',
  query = { scope, pageId: 'guide', blockIds: ['work', 'linked'] };
const available = {
  blockId: 'work',
  kind: 'task',
  status: 'available',
  scope: 'project:work',
  targetId: 'one',
  presentation: 'checklist',
  title: 'Proofs',
  revision: '7',
  checklistCount: 3,
  checklistDoneCount: 1,
};
const response = {
  scope,
  pageId: 'guide',
  revision: '2',
  items: [available, { blockId: 'linked', status: 'unavailable' }],
};
const client = (send) => ({ accessToken: async () => 'test-token', transport: { request: send } });
test('one selected component batch respects grant placeholders and the byte and block boundaries', async () => {
  let calls = 0;
  const c = client(async (path, opts) => {
    calls++;
    assert.equal(path, '/api/agents/v1/memory/guide-components');
    assert.equal(opts.method, 'POST');
    assert.equal(opts.token, 'test-token');
    assert.deepEqual(opts.json, query);
    return response;
  });
  assert.deepEqual(await spaceRequest(c, 'guides components', query), response);
  assert.equal(calls, 1);
  for (const ids of [
    [],
    ['one', 'one'],
    Array.from({ length: 17 }, (_, i) => 'i' + i),
    ['invalid id'],
  ]) {
    await assert.rejects(spaceRequest(c, 'guides components', { ...query, blockIds: ids }), {
      code: 'invalid_arguments',
    });
  }
  assert.equal(calls, 1);
  for (const broken of [
    { ...response, scope: 'memory:other' },
    { ...response, items: [available, available] },
    {
      ...response,
      items: [available, { blockId: 'linked', status: 'unavailable', title: 'hidden' }],
    },
    { ...response, items: [{ ...available, title: 'x'.repeat(32768) }, response.items[1]] },
  ]) {
    await assert.rejects(
      spaceRequest(
        client(async () => broken),
        'guides components',
        query,
      ),
      { code: 'invalid_response' },
    );
  }
  assert.equal(spaceCommands.get('guides components').tool.write, false);
});
test('live task tables validate their projected rows and single-occurrence continuation', async () => {
  const task = {
    ...available,
    presentation: 'table',
    rows: [{ id: 'issue', title: 'Record stems', revision: '1', taskStatus: 'New' }],
    hasMoreRows: true,
  };
  const send = (q, items) =>
    spaceRequest(
      client(async () => ({ ...response, items })),
      'guides components',
      q,
    );
  assert.equal((await send(query, [task, response.items[1]])).items.length, 2);
  const one = { ...query, blockIds: ['work'] };
  await send(one, [{ ...task, nextRowCursor: 'window' }]);
  await send({ ...one, rowCursor: 'window' }, [{ ...task, hasMoreRows: false, rows: [] }]);
  for (const value of [
    { ...task, nextRowCursor: 'window', rows: [task.rows[0], task.rows[0]] },
    { ...task, nextRowCursor: 'window', rows: [{ ...task.rows[0], track: 'mockup' }] },
    { ...task, nextRowCursor: 'window', tableColumns: ['status', 'status'] },
    { ...task, nextRowCursor: 'window', tableColumns: ['review'] },
    { ...task, nextRowCursor: 'window', tableOrder: 'catalog' },
    { ...task, nextRowCursor: 'window', scope: 'memory:studio' },
    { ...task, nextRowCursor: 'window', kind: 'design' },
    { ...task, nextRowCursor: 'window', kind: 'skill' },
    { ...task, nextRowCursor: 'window', presentation: 'gallery' },
    { ...task, hasMoreRows: false, rows: Array(5).fill(task.rows[0]) },
    { ...task, nextRowCursor: 'window', images: [] },
    { ...task },
  ]) {
    await assert.rejects(send(one, [value]), { code: 'invalid_response' });
  }
  await assert.rejects(
    send({ ...one, rowCursor: 'window' }, [{ ...task, nextRowCursor: 'window' }]),
    { code: 'invalid_response' },
  );
  await assert.rejects(send(query, [{ ...task, nextRowCursor: 'window' }, response.items[1]]), {
    code: 'invalid_response',
  });
  await assert.rejects(send({ ...query, rowCursor: 'window' }, []), { code: 'invalid_arguments' });
});

test('linked Guide cards carry their derived inline preview and keep inaccessible cards opaque', async () => {
  const plain = {
    blockId: 'work',
    status: 'available',
    kind: 'guide',
    scope,
    targetId: 'paper',
    targetStamp: 'target-checkpoint',
    presentation: 'card',
    title: 'Paper',
    revision: '1',
  };
  const hidden = { blockId: 'linked', status: 'unavailable' };
  for (const fields of [
    { headerAssetId: 'first', headerAlt: 'Paper' },
    { headerAssetId: 'second', headerAlt: 'Ink' },
    {},
  ]) {
    const visible = { ...plain, ...fields };
    const expected = { ...response, sourceStamp: 'source-checkpoint', items: [visible, hidden] };
    assert.deepEqual(
      await spaceRequest(
        client(async () => expected),
        'guides components',
        query,
      ),
      expected,
    );
  }
  const leaked = { ...response, items: [plain, { ...hidden, headerAssetId: 'secret' }] };
  await assert.rejects(
    spaceRequest(
      client(async () => leaked),
      'guides components',
      query,
    ),
    { code: 'invalid_response' },
  );
});

test('component outlines remain readable without disclosing an embedded target', async () => {
  const source = {
    scope,
    id: 'guide',
    title: 'Editorial',
    revision: '2',
    epoch: 'e',
    checkpoint: '10',
    accessRevision: '1',
    mode: 'outline',
    notModified: false,
    nextCursor: null,
    items: [
      {
        id: 'linked',
        kind: 'component',
        order: 0,
        component: { scope: 'project:secret', targetId: 'one' },
      },
    ],
  };
  const result = await readMemoryPages(
    { get: async () => source },
    { scope, pages: [{ pageId: 'guide', mode: 'outline' }] },
  );
  assert.deepEqual(result.pages[0].items, [{ id: 'linked', kind: 'component', order: 0 }]);
});
test('authorized cover uploads retain source identity, return normalized metadata, and reuse verified input', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'tasker-media-usage-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'cover.png');
  await writeFile(file, 'source file');
  const bytes = await readFile(file),
    hash = createHash('sha256').update(bytes).digest('hex');
  const session = {
    origin: 'https://api.example.test',
    connection_id: 'one',
    profile_id: 'p',
    session_id: 's',
    access_token: 'synthetic',
  };
  const purpose = 'pageCover';
  let open,
    stored = false,
    uploads = 0;
  const view = () => ({
    id: open.id,
    ownerId: 'o',
    size: stored ? 4 : bytes.length,
    fileName: stored ? 'cover.webp' : 'cover.png',
    state: stored ? 'stored' : 'pending',
    published: stored,
  });
  const c = {
    store: { directory: dir, context: 'test' },
    authorizedSession: async () => session,
    transport: {
      request: async (route, v) => {
        if (route.endsWith('sessions')) {
          open ??= v.json;
          assert.deepEqual(v.json, open);
          assert.equal(open.purpose, purpose);
          return view();
        }
        if (route.endsWith('content')) {
          uploads++;
          assert.deepEqual(v.bytes, bytes);
          return null;
        }
        stored = true;
        return view();
      },
    },
  };
  const journal = new MediaJournal(c);
  const prepared = await journal.prepare({
    scope,
    epoch: 'e',
    file,
    contentType: 'image/png',
    purpose,
  });
  for (let i = 0; i < 2; i++) {
    const receipt = await journal.upload(prepared.operationId);
    assert.equal(receipt.size, 4);
    assert.equal(receipt.fileName, 'cover.webp');
    assert.equal(receipt.sourceSha256, hash);
    assert.equal(receipt.sha256, undefined);
  }
  assert.equal(uploads, 1);
  await assert.rejects(
    journal.prepare({ scope, epoch: 'e', file, contentType: 'application/pdf', purpose }),
    { code: 'invalid_arguments' },
  );
  await assert.rejects(
    journal.prepare({ scope, epoch: 'e', file, contentType: 'image/png', purpose: 'designVisual' }),
    { code: 'invalid_arguments' },
  );
  const original = await compareMedia(
    {
      get: async () => ({
        scope,
        collection: 'assets',
        items: [
          {
            id: '1599ce55-b231-40ae-aeab-66eb02f45d3c',
            revision: '7',
            data: { sha256: 'a'.repeat(64), sizeBytes: 4, sourceSha256: hash },
          },
        ],
      }),
    },
    { scope, id: '1599ce55-b231-40ae-aeab-66eb02f45d3c', file },
  );
  assert.equal(original.identical, true);
  assert.equal(original.downloaded, false);
  assert.equal(original.remoteSha256, 'a'.repeat(64));
});
test('each scoped resource listing advertises the bounded filename prefix', () => {
  const scoped = tools.filter((t) => t.route === 'storage/resources');
  assert.equal(scoped.length, 3);
  for (const t of scoped) {
    assert.equal(t.inputSchema.properties.query.maxLength, 128);
    assert.equal(t.inputSchema.properties.query.minLength, 1);
  }
});
test('removed workspace selectors cannot trigger a request', async () => {
  const c = { accessToken: () => assert.fail('no token should be requested') };
  assert.deepEqual([...spaceCommands.keys()], ['guides components']);
  for (const command of ['design grid', 'design review', 'design publish-selection']) {
    await assert.rejects(spaceRequest(c, command, query), { code: 'invalid_arguments' });
  }
  for (const field of ['afterImage', 'focusImage', 'publishedRevision']) {
    await assert.rejects(spaceRequest(c, 'guides components', { ...query, [field]: '1' }), {
      code: 'invalid_arguments',
    });
  }
});

test('private drafts validate workspace fields before invalidating reads or saving', async () => {
  const input = {
    scope,
    pageId: 'launch',
    operationId: '00000000-0000-4000-8000-000000000001',
    epoch: 'one',
    issuedAt: 1,
    action: 'save',
    baseRevision: null,
    draftRevision: null,
  };
  const calls = [];
  const caller = {
    accessToken: async () => {
      calls.push('select');
      return 'test';
    },
    invalidateReads: () => calls.push('invalidate'),
    transport: {
      request: async (route, options) => {
        calls.push(options.json.content);
        return { pageId: input.pageId, operationId: input.operationId, revision: '2' };
      },
    },
  };
  for (const content of [
    { guide: {} },
    { designReview: {} },
    { kind: 'design-group' },
    {
      blocks: [
        {
          kind: 'component',
          component: {
            kind: 'task',
            scope: 'project:work',
            presentation: 'table',
            tableOrder: 'catalog',
          },
        },
      ],
    },
  ]) {
    await assert.rejects(pageDraftRequest(caller, 'edit_draft', { ...input, content }), {
      code: 'invalid_arguments',
    });
  }
  assert.deepEqual(calls, []);
  const content = {
    kind: 'document',
    blocks: [
      {
        id: 'link',
        kind: 'component',
        text: '',
        component: { kind: 'guide', scope, targetId: 'overview', presentation: 'link' },
      },
      {
        id: 'card',
        kind: 'component',
        text: '',
        component: {
          kind: 'task',
          scope: 'project:work',
          targetId: 'open',
          presentation: 'table',
          tableColumns: ['revision'],
          tableOrder: 'Priority',
        },
      },
      { id: 'text', kind: 'markdown', text: 'graph, design, skills' },
    ],
  };
  assert.equal((await pageDraftRequest(caller, 'edit_draft', { ...input, content })).revision, '2');
  assert.deepEqual(calls, ['select', 'invalidate', content]);
});
