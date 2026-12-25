import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { main } from '../src/cli.mjs';
import { readMemoryTree, readMemoryMarkdown } from '../src/documentation.mjs';
import { fixture, origin } from './helpers.mjs';

const scope = 'memory:studio';
const snapshot = { scope, epoch: 'e', checkpoint: '7', accessRevision: '3' };
const digest = 'a'.repeat(64);
const rootPage = {
  id: 'prints',
  revision: '4',
  title: 'Prints',
  path: 'prints',
  parentId: null,
  kind: 'document',
  section: '',
  directory: false,
  order: 0,
  updated: null,
  childCount: 1,
  subtreeVersion: digest,
};
const root = {
  ...snapshot,
  parentId: null,
  title: 'Studio',
  parent: null,
  version: digest,
  etag: digest,
  notModified: false,
  items: [rootPage],
  nextAfter: null,
  totalChildren: 1,
};
async function runCli(f, args) {
  let output = '',
    error = '';
  const code = await main([...args, '--origin', origin, '--allow-local', '--json'], {
    directory: f.directory,
    fetchImpl: f.transport.fetch,
    stdout: {
      write: (text) => {
        output += text;
      },
    },
    stderr: {
      write: (text) => {
        error += text;
      },
    },
  });
  return { code, payload: JSON.parse(output || error) };
}

test('the CLI opens a space once without loading images or content; legacy and child reads remain available', async (t) => {
  const calls = [];
  const home = {
    kind: 'guide',
    description: 'Screen references',
    destinations: ['pages', 'settings'],
  };
  const f = await fixture(t, async (url) => {
    calls.push(url);
    assert.equal(url.pathname, '/api/agents/v1/memory/tree');
    const query = Object.fromEntries(url.searchParams);
    assert.equal(query.scope, scope);
    if (query.outline === 'home') {
      return Response.json({ ...root, home });
    }
    if (query.parentId === 'prints') {
      return Response.json({
        ...root,
        parentId: 'prints',
        parent: rootPage,
        items: [{ ...rootPage, id: 'labels', parentId: 'prints' }],
      });
    }
    return Response.json(root);
  });
  const page = await runCli(f, ['memory', 'tree', '--scope', scope, '--outline', 'home']);
  assert.equal(page.code, 0);
  assert.deepEqual(page.payload.data.home, home);
  assert.deepEqual(page.payload.data.items, [rootPage]);
  assert.equal(calls.length, 1);
  assert.equal(
    (await readMemoryTree(f.client, { scope, parentId: 'prints' })).items[0].id,
    'labels',
  );
  assert.equal((await readMemoryTree(f.client, { scope })).home, undefined);
  await assert.rejects(readMemoryTree(f.client, { scope, outline: 'home', parentId: 'prints' }), {
    code: 'invalid_arguments',
  });
  await assert.rejects(readMemoryTree(f.client, { scope, outline: 'home', after: 'prints' }), {
    code: 'invalid_arguments',
  });
  await assert.rejects(readMemoryTree(f.client, { scope, outline: 'design' }), {
    code: 'invalid_arguments',
  });
  assert.equal(calls.length, 3);
  for (const stale of [
    { ...home, kind: 'skills' },
    { ...home, destinations: ['pages', 'review'] },
  ]) {
    const client = { get: async () => ({ ...root, home: stale }) };
    await assert.rejects(readMemoryTree(client, { scope, outline: 'home' }), {
      code: 'invalid_response',
    });
  }
});

test('an exact page read preserves authored instructions and rejects mismatched revisions', async () => {
  const config = {
    spaceInstructions: 'Use the studio glossary.',
    agentInstructions: 'Ask who approved the proof.',
  };
  const markdown = {
    ...snapshot,
    id: 'press',
    revision: '7',
    updated: null,
    creator: null,
    lastEditor: null,
    assetIds: [],
    markdown: '# Proof review',
    ...config,
  };
  const item = { id: 'press', revision: '7' };
  const exact = await readMemoryMarkdown(
    {
      get: async (route, q) => {
        assert.equal(route, 'memory/markdown');
        assert.equal(q.pageId, item.id);
        assert.equal(q.revision, item.revision);
        return markdown;
      },
    },
    { scope, pageId: item.id, revision: item.revision },
  );
  assert.equal(exact.spaceInstructions, config.spaceInstructions);
  assert.equal(exact.agentInstructions, config.agentInstructions);
  for (const bad of [{ scope: 'memory:other' }, { id: 'other' }, { revision: '8' }]) {
    await assert.rejects(
      readMemoryMarkdown(
        { get: async () => ({ ...markdown, ...bad }) },
        { scope, pageId: item.id, revision: item.revision },
      ),
      { code: 'invalid_response' },
    );
  }
});

test('the CLI saves only the named historical image and preserves an existing file and denied revisions', async (t) => {
  const bytes = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvA8ACAAdQjmb3pv+BiOh/AAA=', 'base64');
  const proof = {
    scope,
    pageId: 'mobile',
    blockId: 'screen',
    revision: '4',
    assetId: 'old',
    assetRevision: '2',
    originalBytes: 999,
    originalContentType: 'image/png',
  };
  const f = await fixture(t, async (url) => {
    assert.equal(url.pathname, '/api/agents/v1/memory/image-version');
    const q = Object.fromEntries(url.searchParams);
    if (q.atRevision === '3') {
      return Response.json({ error: { code: 'agent_permission_denied' } }, { status: 403 });
    }
    assert.deepEqual(q, { scope, pageId: 'mobile', blockId: 'screen', atRevision: '4' });
    return new Response(bytes, {
      headers: { 'Content-Type': 'image/webp', 'X-Genius-Image-Version': JSON.stringify(proof) },
    });
  });
  const select = [
    'memory',
    'view-image',
    '--scope',
    scope,
    '--page',
    'mobile',
    '--block',
    'screen',
    '--at-revision',
  ];
  const file = join(f.directory, 'old.webp');
  const first = await runCli(f, [...select, '4', '--file', file]);
  assert.equal(first.code, 0, JSON.stringify(first));
  assert.equal(first.payload.data.assetId, 'old');
  assert.equal(first.payload.data.revision, '4');
  assert.deepEqual(await readFile(file), bytes);
  assert.notEqual((await runCli(f, [...select, '4', '--file', file])).code, 0);
  assert.deepEqual(await readFile(file), bytes);
  const denied = join(f.directory, 'denied.webp');
  assert.notEqual((await runCli(f, [...select, '3', '--file', denied])).code, 0);
  await assert.rejects(stat(denied), { code: 'ENOENT' });
});

test('the client reads a selected current page image in one request with its revision proof', async (t) => {
  const bytes = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvA8ACAAdQjmb3pv+BiOh/AAA=', 'base64');
  const selected = { scope, pageId: 'mobile', blockId: 'screen' };
  const proof = {
    ...selected,
    revision: '9',
    assetId: 'picture',
    assetRevision: '2',
    originalBytes: 520,
    originalContentType: 'image/png',
  };
  const calls = [];
  const f = await fixture(t, async (url) => {
    calls.push(url.pathname);
    assert.deepEqual(Object.fromEntries(url.searchParams), selected);
    return new Response(bytes, {
      headers: { 'Content-Type': 'image/webp', 'X-Genius-Image-Version': JSON.stringify(proof) },
    });
  });
  const { readMemoryImagePixels } = await import('../src/memory-image-pixels.mjs');
  const output = await readMemoryImagePixels(f.client, selected);
  assert.equal(output.metadata.revision, '9');
  assert.deepEqual(output.bytes, bytes);
  assert.deepEqual(calls, ['/api/agents/v1/memory/image']);
});
