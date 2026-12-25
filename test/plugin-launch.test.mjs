import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import meta from '../package.json' with { type: 'json' };
import manifest from '../mcp.json' with { type: 'json' };

const run = promisify(execFile);

// npm can mistake the plugin checkout itself for an installed dependency. A
// plain node <path-to-cli> smoke test cannot detect what npx will run instead.
test(
  'the plugin starts its pinned executable in the checkout and in a new project',
  { timeout: 60000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'tasker-launch-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const [plugin, project, old, stub, home] = ['plugin', 'project', 'old', 'server', 'home'].map(
      (n) => join(root, n),
    );
    for (const dir of [plugin, project, old, stub, home]) {
      await mkdir(dir);
    }
    const { name, version } = meta;
    const { command, args } = manifest.mcpServers.geniustasker;
    const spec = { name, version, bin: { geniustasker: 'bin.js' } };
    await writeFile(join(plugin, 'package.json'), JSON.stringify(spec));
    await writeFile(join(stub, 'package.json'), JSON.stringify(spec));
    await writeFile(join(old, 'geniustasker'), '#!/usr/bin/env node\nprocess.exit(73);\n', {
      mode: 0o755,
    });
    await writeFile(
      join(stub, 'bin.js'),
      "#!/usr/bin/env node\nconsole.log(JSON.stringify({version:require('./package.json').version,args:process.argv.slice(2)}));\n",
      { mode: 0o755 },
    );
    const env = {
      PATH: old + delimiter + process.env.PATH,
      HOME: home,
      CI: '1',
      npm_config_cache: join(root, 'cache'),
      npm_config_userconfig: join(home, 'empty'),
      npm_config_audit: 'false',
      npm_config_fund: 'false',
      npm_config_browser: 'false',
      npm_config_fetch_retries: '0',
      npm_config_update_notifier: 'false',
    };
    const pack = await run(
      'npm',
      ['pack', '--json', '--offline', '--ignore-scripts', '--browser=false'],
      { env, cwd: stub },
    );
    const bytes = await readFile(join(stub, JSON.parse(pack.stdout)[0].filename));
    const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
    // Serve a tiny self-contained test executable. No registry, login or account
    // is needed and the user's dependencies and global tools stay untouched.
    const server = createServer((req, res) => {
      if (req.url === '/fixture.tgz') {
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        res.end(bytes);
        return;
      }
      if (decodeURIComponent(req.url) !== '/' + name) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          name,
          'dist-tags': { beta: version },
          versions: {
            [version]: {
              ...spec,
              dist: { integrity, tarball: env.npm_config_registry + 'fixture.tgz' },
            },
          },
        }),
      );
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    env.npm_config_registry = 'http://127.0.0.1:' + server.address().port + '/';
    async function check(cwd, offline) {
      const { stdout } = await run(command, args, {
        cwd,
        env: { ...env, npm_config_offline: String(offline) },
        timeout: 20000,
      });
      assert.deepEqual(JSON.parse(stdout), {
        version,
        args: ['mcp', '--environment', 'production', '--context', 'tasker-beta'],
      });
    }
    try {
      await check(plugin, false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
    await check(project, true);
    await check(plugin, true);
    assert.deepEqual(await readdir(project), []);
    assert.deepEqual(await readdir(plugin), ['package.json']);
  },
);
