import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import * as fs from 'node:fs';
import engine from '../policy.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = join(root, 'cli.mjs');
function submit(bytes, args) {
  const r = spawnSync(process.execPath, [cli, ...args], {
    input: bytes,
    encoding: 'utf8',
    windowsHide: true
  });
  assert.equal(r.status, 1, r.stderr);
  return JSON.parse(r.stdout);
}

test('read real Git tree bytes without asking the filesystem to materialize the names', (t) => {
  const git = spawnSync('git', ['--version']);
  if (git.error?.code === 'ENOENT') return t.skip('This fixture needs Git');
  const work = join(root, '.work');
  fs.mkdirSync(work, { recursive: true });
  assert(!fs.lstatSync(work).isSymbolicLink());
  const dir = fs.mkdtempSync(join(fs.realpathSync(work), 'git-'));
  t.after(() => {
    const actual = fs.realpathSync(dir);
    assert.equal(actual, dir);
    assert.equal(dirname(actual), fs.realpathSync(work));
    assert(!fs.lstatSync(dir).isSymbolicLink());
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  function command(args, input) {
    const p = spawnSync('git', args, { cwd: dir, input, windowsHide: true });
    assert.equal(p.status, 0, p.stderr?.toString());
    return p.stdout;
  }
  command(['init', '--bare', '--quiet', '--template=', '.']);
  const files = engine.samples.studio.map((path, i) => {
    const oid = command(['hash-object', '-w', '--stdin'], 'take ' + i)
      .toString()
      .trim();
    return '100644 blob ' + oid + '\t' + path.split('/')[1] + '\0';
  });
  const mix = command(['mktree', '-z'], files.join('')).toString().trim();
  const tree = command(['mktree', '-z'], '040000 tree ' + mix + '\tMix\0')
    .toString()
    .trim();
  const paths = command(['ls-tree', '-rz', '--name-only', tree]);
  const result = submit(paths, ['--nul', '--policy', 'combined']);
  assert.deepEqual(result.findings[0].paths, engine.samples.studio);
  assert.equal(result.findings[0].destination, 'mix/take-é.wav');
});

test('live MCP guidance matches published receipts and gets no file names', () => {
  const secret = 'private-inventory-marker';
  const result = submit(
    [secret + '/A', secret + '/a', secret + '/A', 'cover', 'Cover/art', 'FX/rain', 'fx/fog'].join(
      '\n'
    ),
    ['--policy', 'combined', '--cite']
  );
  assert.equal(result.guides.length, 4);
  assert(!JSON.stringify(result.guides).includes(secret));
  assert.equal(new Set(result.guides.map((g) => g.objectId)).size, 4);
  for (const g of result.guides) {
    assert.equal(g.query, engine.rules[g.rule].query);
    assert.match(g.publishedReceipt, /^qr_/);
    assert.match(g.bundleSha256, /^sha256-/);
  }
  const ask = submit('one\n', ['--compare', '--cite']);
  assert.equal(ask.guides[0].rule, 'contract');
});
