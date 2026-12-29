// Run from the public checkout. No installed dependencies or account required.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';

const root = realpathSync(join(import.meta.dirname, '..'));
const names = [
  'geniustasker',
  'geniustasker-planning',
  'geniustasker-memory',
  'geniustasker-documentation',
  'geniustasker-media',
  'geniustasker-feedback',
];
const shared = 'geniustasker/references/guide/';
const publicGuide =
  /^(?:LICENSE|docs\/[A-Z][A-Z_]*\.md|examples\/mcp\.json|remote\/tool-catalog\.json)$/;
const skillFile = /^skills\/([a-z-]+)\/(?:SKILL\.md|agents\/openai\.yaml|references\/[a-z-]+\.md)$/;

function destination(source) {
  if (publicGuide.test(source)) {
    return shared + source;
  }
  if (names.includes(source.match(skillFile)?.[1])) {
    return source.slice('skills/'.length);
  }
  throw Error('Unsupported skill reference ' + source);
}

// Collect the complete set of linked public documents before touching the destination.
// Keep shared guides inside one skill so hosts only see skill folders at the top level.
function bundle() {
  const pending = new Set(['LICENSE']);
  for (const name of names) {
    pending.add('skills/' + name + '/SKILL.md');
    pending.add('skills/' + name + '/agents/openai.yaml');
  }
  const files = new Map();
  for (const source of pending) {
    const target = destination(source);
    const path = join(root, source);
    if (realpathSync(path) !== path) {
      throw Error('Unexpected link in ' + source);
    }
    let text = readFileSync(path, 'utf8');
    if (source.endsWith('.md')) {
      text = text.replace(/\]\((?![a-z]+:)([^#)\s]+)(?=[#)])/gi, (_, link) => {
        const local = posix.join(posix.dirname(source), link);
        const relative = posix.relative(posix.dirname(target), destination(local));
        pending.add(local);
        return '](' + relative;
      });
    }
    files.set(target, text);
  }
  return files;
}

function exportSkills(dir) {
  if (process.argv.length !== 3 || !dir || dir.startsWith('-')) {
    throw Error('Usage: node bin/export-skills.mjs <new-directory>');
  }
  const files = bundle();
  const out = resolve(dir);
  try {
    mkdirSync(out);
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw Error('That path already exists. Choose a new directory.', { cause: error });
    }
    throw error;
  }
  for (const [target, text] of files) {
    const path = join(out, target);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, { flag: 'wx' });
  }
  console.log(
    'Exported ' + names.length + ' skills. Keep all six folders together when you install them.',
  );
}

try {
  exportSkills(process.argv[2]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
