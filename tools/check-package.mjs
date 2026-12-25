import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { execFileSync } from 'node:child_process';
import { readFile, lstat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const [pack] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: root,
    encoding: 'utf8',
  }),
);
const metadata = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
if (
  metadata.name !== '@pulsarinteractive/geniustasker' ||
  metadata.publishConfig?.access !== 'public' ||
  metadata.publishConfig?.tag !== 'beta' ||
  !/^\d+\.\d+\.\d+-beta\.\d+$/.test(metadata.version)
) {
  throw Error('Release metadata must target the reviewed beta package');
}
if (metadata.license !== 'MIT' || !pack.files.some((entry) => entry.path === 'LICENSE')) {
  throw Error('The public archive must include its MIT license');
}
const readme = await readFile(join(root, 'README.md'), 'utf8');
if (readme.split('\n')[0] !== '# GeniusTasker CLI & MCP' || /private beta/i.test(readme)) {
  throw Error('Use the product title and keep release details in the documentation');
}
const allowed =
  /^(remote\/(?:tool-catalog|workflows)\.json|LICENSE|LICENSES\/Apache-2\.0\.txt|THIRD_PARTY_NOTICES\.md|package\.json|README\.md|CHANGELOG\.md|CONTRIBUTING\.md|SECURITY\.md|examples\/(?:mcp\.json|codex\.toml)|plugin\.json|mcp\.json|docs\/[A-Z][A-Z_]*\.md|bin\/[a-z-]+\.mjs|src\/[a-z-]+\.(?:mjs|d\.mts)|skills\/[a-z-]+\/SKILL\.md|skills\/[a-z-]+\/references\/[a-z-]+\.md|skills\/[a-z-]+\/agents\/openai\.yaml)$/;
for (const entry of pack.files) {
  if (!allowed.test(entry.path)) {
    throw Error(`Unexpected package file: ${entry.path}`);
  }
  const path = join(root, entry.path),
    stat = await lstat(path);
  // The shared discovery catalog contains the public schemas for every hosted tool.
  const limit =
    entry.path === 'remote/tool-catalog.json' || entry.path === 'remote/workflows.json'
      ? 144 * 1024
      : 100000;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > limit) {
    throw Error(
      `Invalid package file or size: ${entry.path} (${stat.size} bytes, maximum ${limit})`,
    );
  }
  const text = await readFile(path, 'utf8');
  if (
    /sk-proj-[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\/Users\/|\.dev\.vars|AGENT_USER_IDS\s*[:=]/u.test(
      text,
    )
  ) {
    throw Error(`Private material in package: ${entry.path}`);
  }
  if (entry.path.endsWith('.mjs')) {
    execFileSync(process.execPath, ['--check', path], { stdio: 'pipe' });
    for (const match of text.matchAll(/(?:from\s*|import\()['"]([^'"]+)['"]/g)) {
      const target = match[1];
      if (target.startsWith('.') && !resolve(path, '..', target).startsWith(root)) {
        throw Error('Import escapes standalone package');
      }
      if (target.startsWith('/')) {
        throw Error('Absolute package import');
      }
    }
  }
}
console.log(
  `Standalone package checked: ${pack.files.length} allowlisted files, ${pack.unpackedSize} unpacked bytes. No publication performed.`,
);

if (process.argv.includes('--install')) {
  const clean = await mkdtemp(join(tmpdir(), 'tasker-agent-package-'));
  try {
    // Exercise npm's real selection, outside the checkout. Install production
    // dependencies only, using the same reviewed lock as the build. The MCP
    // subprocess sees an empty home and no delegated credentials.
    const [actual] = JSON.parse(
      execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', clean], {
        cwd: root,
        encoding: 'utf8',
      }),
    );
    assert.deepEqual(actual.files, pack.files);
    const archive = resolve(clean, actual.filename);
    assert.equal(archive, join(clean, actual.filename.split('/').pop()));
    execFileSync('tar', ['-xzf', archive], { cwd: clean });
    const installed = join(clean, 'package');
    await copyFile(join(root, 'package-lock.json'), join(installed, 'package-lock.json'));
    execFileSync(
      'npm',
      ['ci', '--prefer-offline', '--ignore-scripts', '--omit=dev', '--no-fund', '--no-audit'],
      { cwd: installed, stdio: 'pipe', timeout: 90000 },
    );
    for (const entry of actual.files) {
      assert.deepEqual(
        await readFile(join(installed, entry.path)),
        await readFile(join(root, entry.path)),
        entry.path,
      );
    }
    const read = async (name) => JSON.parse(await readFile(join(installed, name), 'utf8'));
    const config = (await read('mcp.json')).mcpServers.geniustasker;
    const [yes, preferCache, noScripts, spec, ...args] = config.args;
    assert.equal(config.command, 'npx');
    assert.equal(yes, '-y');
    assert.equal(preferCache, '--prefer-offline');
    assert.equal(noScripts, '--ignore-scripts');
    assert.equal(spec, 'geniustasker-plugin@npm:' + metadata.name + '@' + metadata.version);
    assert.deepEqual(args, ['mcp', '--environment', 'production', '--context', 'tasker-beta']);
    const home = join(clean, 'empty-home');
    await mkdir(home, { mode: 0o700 });
    const transport = new StdioClientTransport({
      command: process.execPath,
      cwd: home,
      args: [join(installed, metadata.bin.geniustasker), ...args],
      env: { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, CI: '1' },
      stderr: 'pipe',
    });
    const client = new Client({ name: 'package-smoke', version: '1.0.0' });
    try {
      await client.connect(transport);
      const { tools } = await client.listTools();
      const names = new Set(tools.map((t) => t.name));
      assert.equal(names.size, tools.length);
      for (const tool of await read('remote/tool-catalog.json')) {
        assert.ok(names.has(tool.name), tool.name);
      }
      assert.ok(!names.has('tasker_graph'));
      const guides = await read('remote/workflows.json');
      for (const [topic, definition] of Object.entries(guides.topics)) {
        const result = await client.callTool({ name: 'tasker_workflow', arguments: { topic } });
        assert.deepEqual(
          result.structuredContent?.data,
          { topic, version: guides.version, ...definition },
          topic,
        );
      }
      const skillFiles = actual.files.filter((f) => f.path.endsWith('/SKILL.md'));
      assert.ok(skillFiles.some((f) => f.path === 'skills/geniustasker/SKILL.md'));
      const paths = new Set(actual.files.map((f) => resolve(installed, f.path)));
      for (const f of actual.files.filter(
        (f) => f.path.startsWith('skills/') && f.path.endsWith('.md'),
      )) {
        const text = await readFile(join(installed, f.path), 'utf8');
        for (const [, target] of text.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g)) {
          if (!target.startsWith('https://')) {
            assert.ok(
              paths.has(resolve(installed, f.path, '..', target)),
              f.path + ' -> ' + target,
            );
          }
        }
      }
      console.log(
        'Isolated package OK. ' +
          skillFiles.length +
          ' skills, ' +
          names.size +
          ' local tools and ' +
          Object.keys(guides.topics).length +
          ' workflows. No login or account calls.',
      );
    } finally {
      await client.close();
    }
  } finally {
    await rm(clean, { recursive: true, force: true });
  }
}
