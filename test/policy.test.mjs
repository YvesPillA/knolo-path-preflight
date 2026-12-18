import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import engine from '../policy.js';

const { inspect, lines, compare, samples } = engine;
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const run = (args, input = '') =>
  spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8' });

test('the two studio takes need both switches to collide', () => {
  const answer = compare(samples.studio);
  assert.equal(answer.status, 'ask');
  assert.deepEqual(
    answer.results.map((x) => x.status),
    ['clear', 'clear', 'clear', 'hold']
  );
  assert.deepEqual(answer.results[3].findings, [
    {
      rule: 'overlap',
      destination: 'mix/take-é.wav',
      rows: [1, 2],
      paths: samples.studio
    }
  ]);
  assert(compare(samples.fixed).results.every((r) => r.status === 'clear'));
  assert.equal(compare(samples.fixed).status, 'ask');
});

test('a path component is different from an arbitrary string prefix', () => {
  assert.equal(inspect(['art', 'artist/poster.png'], 'combined').status, 'clear');
  for (const paths of [samples.prefix, [...samples.prefix].reverse()]) {
    const [pair] = inspect(paths, 'ascii').findings;
    assert.equal(pair.rule, 'prefix');
    assert.equal(pair.destination, 'cover');
    assert.equal(pair.paths[0], 'Cover');
  }
});

test('merged parents are reviewable until a leaf also conflicts', () => {
  const r = inspect(samples.merge, 'ascii');
  assert.equal(r.status, 'review');
  assert.equal(r.findings[0].rule, 'merge');
  const deep = inspect(['FX/tape/take.wav', 'fx/tape/TAKE.wav'], 'combined');
  assert.equal(deep.status, 'hold');
  assert.deepEqual(
    deep.findings.map((f) => f.rule),
    ['merge', 'overlap']
  );
  assert.deepEqual(
    deep.findings.map((f) => f.destination),
    ['fx', 'fx/tape/take.wav']
  );
});

test('keep original row positions, including repeats, without changing the input', () => {
  const manifest = Object.freeze(['A', 'A', 'A', 'a', 'a', 'a/demo']);
  const result = inspect(manifest, 'ascii');
  assert.deepEqual(
    result.findings.map((f) => [f.rule, ...f.rows]),
    [
      ['duplicate', 1, 2],
      ['duplicate', 4, 5],
      ['overlap', 1, 4],
      ['prefix', 1, 6]
    ]
  );
  assert.deepEqual(
    result.actions.map((a) => a.rule),
    ['duplicate', 'overlap', 'prefix']
  );
});

test('ASCII means A to Z only, without silent whitespace or Unicode changes', () => {
  assert.equal(
    inspect(['Ä', 'ä', 'x ', 'x', '①', '1', 'constructor', '__proto__'], 'combined').status,
    'clear'
  );
  assert.equal(inspect(['A\u0301', 'á'], 'combined').status, 'clear'); // NFC first yields uppercase Á.
  assert.equal(inspect(['é', 'e\u0301'], 'nfc').status, 'hold');
  assert.deepEqual(lines(' first \r\nsecond\n'), [' first ', 'second']);
});

test('invalid paths or a missing policy do not pass', () => {
  for (const s of [
    '',
    '/abs',
    'X:abc',
    'a\\b',
    'q/../x',
    '.',
    'ab//cd',
    'x/',
    '\0',
    '\uFEFFa',
    '\ud800',
    3
  ]) {
    assert.throws(() => inspect(['ok', s], 'exact'), /Row 2/);
  }
  assert.throws(() => inspect([], 'combined'));
  assert.throws(() => inspect(['x'], 'toString'));
  assert.throws(() => inspect(['x']));
});

test('deep manifests do not need recursive traversal or a collision cross-product', () => {
  const path = 'deep/'.repeat(12000);
  assert.equal(inspect([path + 'A', path + 'a'], 'combined').findings.length, 1);
  assert.equal(inspect(Array(40000).fill('repeat'), 'exact').findings.length, 1);
});

// Independent reference model. All two-row comparisons are enumerated without
// a tree. For this small alphabet a lookup table defines the two transformations.
const names = ['D', 'd', 'D/a', 'd/a', 'd/A', 'D/b', 'd/a/z', 'D/A/Z', 'a', 'A', 'é', 'e\u0301'];
function oracle(paths, policy) {
  const alias = {};
  if (['ascii', 'combined'].includes(policy)) Object.assign(alias, { A: 'a', D: 'd', Z: 'z' });
  if (['nfc', 'combined'].includes(policy)) alias['e\u0301'] = 'é';
  const hits = new Set();
  for (let i = 0; i < paths.length; i++)
    for (let j = 0; j < i; j++) {
      const a = paths[i].split('/'),
        b = paths[j].split('/');
      const x = a.map((c) => alias[c] ?? c),
        y = b.map((c) => alias[c] ?? c);
      if (paths[i] === paths[j]) {
        hits.add('duplicate ' + x.join('/'));
        continue;
      }
      const len = Math.min(x.length, y.length);
      let n = 0;
      while (n < len && x[n] === y[n]) {
        if (n < len - 1 && a[n] !== b[n]) hits.add('merge ' + x.slice(0, n + 1).join('/'));
        n++;
      }
      if (n === len)
        hits.add((x.length === y.length ? 'overlap ' : 'prefix ') + x.slice(0, n).join('/'));
    }
  return hits;
}
test('6,912 ordered manifests agree with the pairwise oracle and every witness reproduces alone', () => {
  let count = 0;
  for (const policy of engine.policies)
    for (const a of names)
      for (const b of names)
        for (const c of names) {
          const manifest = [a, b, c];
          const got = inspect(manifest, policy);
          const observed = new Set();
          for (const hit of got.findings) {
            const key = hit.rule + ' ' + hit.destination;
            assert.deepEqual(
              hit.rows.map((n) => manifest[n - 1]),
              hit.paths
            );
            assert(oracle(hit.paths, policy).has(key), key);
            observed.add(key);
          }
          assert.deepEqual(observed, oracle(manifest, policy));
          count++;
        }
  assert.equal(count, 6912);
});

test('CLI handles input framing, malformed bytes, policy selection and gate exit codes', () => {
  const ascii = ['--policy', 'ascii'];
  const ok = run(ascii, 'A\r\nb\r\n');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).entries, 2);
  const review = run(ascii, 'Folder/a\nfolder/b\n');
  assert.equal(review.status, 1);
  assert.equal(JSON.parse(review.stdout).status, 'review');
  assert.equal(run(['--compare'], 'x\n').status, 1);
  assert.equal(run([...ascii, '--nul'], 'x\0X\0').status, 1);
  assert.equal(run([...ascii, '--nul'], 'x').status, 2);
  assert.equal(run(ascii, Buffer.from([0xc3, 0x28])).status, 2);
  assert.equal(run(ascii, 'x\n\nb').status, 2);
  assert.equal(run(['--demo', '--policy', 'combined']).status, 0);
  assert.equal(run(['--policy', 'unknown'], 'x').status, 2);
  assert.equal(run(['--compare', ...ascii], 'x').status, 2);
});
