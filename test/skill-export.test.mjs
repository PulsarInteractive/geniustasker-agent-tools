import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFile(file, 'utf8');
const run = (cwd, ...args) =>
  spawnSync(process.execPath, [join(root, 'bin/export-skills.mjs'), ...args], {
    cwd,
    encoding: 'utf8',
    env: { HOME: cwd },
  });

async function profile(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'tasker-skill-'));
  t.after(() => rm(cwd, { force: true, recursive: true }));
  return cwd;
}

test('standalone install includes planning and all local links still resolve after relocation', async (t) => {
  const cwd = await profile(t);
  const result = run(cwd, 'Tasker skills');
  assert.equal(result.status, 0, result.stderr);
  const dest = join(cwd, 'host', 'skills');
  await mkdir(dirname(dest));
  await rename(join(cwd, 'Tasker skills'), dest);
  const names = (await readdir(join(root, 'skills'))).sort();
  assert.deepEqual((await readdir(dest)).sort(), names);
  assert.ok(names.includes('geniustasker-planning'));
  for (const name of names) {
    const metadata = join(name, 'agents', 'openai.yaml');
    assert.equal(await read(join(dest, metadata)), await read(join(root, 'skills', metadata)));
    assert.ok((await read(join(dest, name, 'SKILL.md'))).includes('name: ' + name + '\n'));
  }
  const planning = join(dest, 'geniustasker-planning', 'SKILL.md');
  const match = (await read(planning)).match(/\]\(([^)]+)#plan-a-release-in-two-phases\)/);
  assert.ok(match);
  assert.match(
    await read(resolve(dirname(planning), match[1])),
    /^## Plan a release in two phases$/m,
  );
  const paths = await readdir(dest, { recursive: true });
  for (const path of paths.filter((p) => p.endsWith('.md'))) {
    const page = join(dest, path);
    for (const [, target] of (await read(page)).matchAll(/\]\((?![a-z]+:)([^#)\s]+)/gi)) {
      const file = resolve(dirname(page), target);
      assert.ok(!relative(dest, file).startsWith('..' + sep), path + ' → ' + target);
      assert.ok((await read(file)).length > 0, path + ' → ' + target);
    }
  }
});

test('export only creates a new directory and never merges into existing profiles', async (t) => {
  const cwd = await profile(t);
  assert.notEqual(run(cwd).status, 0);
  assert.notEqual(run(cwd, 'extra', 'args').status, 0);
  assert.deepEqual(await readdir(cwd), []);
  assert.equal(run(cwd, 'out').status, 0);
  const own = join(cwd, 'out', 'geniustasker', 'SKILL.md');
  await writeFile(own, 'keep my changes');
  await symlink('out', join(cwd, 'link'), 'dir');
  for (const path of ['out', 'link', own]) {
    const result = run(cwd, path);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /already exists/i);
    assert.equal(await read(own), 'keep my changes');
  }
});
