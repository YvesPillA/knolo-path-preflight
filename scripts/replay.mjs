import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname, resolve } from 'node:path';
import * as fs from 'node:fs';
import assert from 'node:assert/strict';
import engine from '../policy.js';
import { ask } from './mount.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const artifact = join(root, 'evidence');
const load = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, content) => fs.writeFileSync(file, JSON.stringify(content, null, 2) + '\n');
const direct = resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const mode = direct ? process.argv[2] || '--replay' : '--cite';
assert(['--verify', '--record', '--replay', '--cite'].includes(mode));
const bin = (pkg, command) => join(root, 'node_modules', '@knolo', pkg, 'bin', command + '.mjs');
const cli = bin('cli', 'knolo'),
  box = bin('box', 'knolo-box'),
  mcp = bin('mcp', 'knolo-mcp');

const work = resolve(root, '.work');
fs.mkdirSync(work, { recursive: true });
assert(!fs.lstatSync(work).isSymbolicLink());
const home = fs.mkdtempSync(join(fs.realpathSync(work), 'run-'));
const env = { HOME: home, USERPROFILE: home, TMPDIR: home, TEMP: home, TMP: home };
for (const key of ['SystemRoot', 'WINDIR', 'PATH', 'LANG', 'LC_ALL']) {
  if (process.env[key]) env[key] = process.env[key];
}
const options = { cwd: home, env };
function run(tool, ...args) {
  const p = spawnSync(process.execPath, [tool, ...args], {
    ...options,
    timeout: 30000,
    encoding: 'utf8',
    windowsHide: true
  });
  if (p.error) throw p.error;
  if (p.status !== 0) throw Error(args[0] + ' ' + p.stderr + p.stdout);
  return p.stdout;
}

function check(folder, name, pin, record) {
  const path = (suffix) => join(folder, name + '.' + suffix + '.json');
  const receipt = path('receipt'),
    image = join(folder, 'skills.v5');
  const raw = load(receipt).receipt;
  assert.equal(raw.query, engine.rules[name].query);
  const hit = raw.queryResult.hits[0];
  assert(hit?.objectId, name + ' returned no chunk');
  const verify = JSON.parse(run(cli, 'receipt', 'verify', receipt, '--pack', image));
  const cite = JSON.parse(run(cli, 'receipt', 'cite', receipt, '--pack', image));
  assert.equal(verify.ok, true);
  assert.equal(verify.redactedCaller, true);
  assert.equal(verify.integrity, 'record-and-replay');
  assert.equal(verify.decision, 'allow');
  assert.equal(verify.receiptId, raw.receiptId);
  assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
  if (record) {
    save(path('verify'), verify);
    save(path('cite'), cite);
  } else {
    assert.deepEqual(verify, load(path('verify')));
    assert.deepEqual(cite, load(path('cite')));
  }
  if (mode !== '--cite') console.log(name, verify.receiptId, verify.integrity, cite.bundleSha256);
  return hit.objectId;
}

function audit(folder, record = false) {
  const pin = load(join(folder, 'pins.json')).scopes.skills;
  const report = load(join(folder, 'export-report.json'));
  assert.equal(report.ok, true);
  assert.equal(report.license, 'Apache-2.0');
  assert.deepEqual(report.findings, []);
  assert.equal(report.images.length, 1);
  assert.equal(report.images[0].scope, 'skills');
  assert.equal(report.images[0].sha256, pin.sha256);
  assert.equal(report.images[0].stateRoot, pin.stateRoot);
  const ids = {};
  for (const name of Object.keys(engine.rules)) ids[name] = check(folder, name, pin, record);
  assert.equal(new Set(Object.values(ids)).size, Object.keys(ids).length);
  return { pin, ids };
}

async function buildAndQuery() {
  const publisher = join(home, 'publisher'),
    reader = join(home, 'reader');
  const config = join(publisher, 'box.json');
  const managed = join(publisher, 'empty');
  fs.mkdirSync(managed, { recursive: true });
  run(
    box,
    'init',
    '--config',
    config,
    '--skills',
    join(root, 'skills'),
    '--managed-skills',
    managed,
    '--agent',
    'path-author'
  );
  run(box, 'build', '--config', config);
  run(box, 'export', '--config', config, '--out', reader, '--license', 'Apache-2.0');
  const output = resolve(home, load(config).output);
  for (const name of ['policy.json', 'pins.json'])
    fs.copyFileSync(join(output, name), join(reader, name));
  const reportFile = join(reader, 'export-report.json');
  const report = load(reportFile);
  for (const entry of report.images) {
    assert.equal(resolve(entry.path), join(reader, 'skills.v5'));
    entry.path = 'skills.v5';
  }
  save(reportFile, report);
  assert.deepEqual(Object.keys(load(join(reader, 'pins.json')).scopes), ['skills']);
  assert.deepEqual(load(join(reader, 'pins.json')).skipped, []);
  const pin = load(join(reader, 'pins.json')).scopes.skills;
  const image = join(reader, 'skills.v5');
  console.log('Image', pin.sha256, pin.stateRoot);
  const hits = await search(reader, engine.rules);
  const top = {};
  for (const { rule, hit } of hits) {
    console.log(rule, JSON.stringify(hit.excerpt.slice(0, 100)));
    top[rule] = hit.objectId;
    run(
      cli,
      'receipt',
      'export',
      hit.receiptId,
      '--config',
      join(home, 'mount.json'),
      '--redact',
      '--out',
      join(reader, rule + '.receipt.json')
    );
  }
  const measured = audit(reader, true);
  assert.deepEqual(measured.ids, top);
  return { reader, image, measured };
}

async function search(reader, questions) {
  const pin = load(join(reader, 'pins.json')).scopes.skills;
  const image = join(reader, 'skills.v5');
  const cfg = join(home, 'mount.json');
  const readerHome = join(home, 'reader-home');
  fs.mkdirSync(readerHome);
  save(cfg, {
    agentId: 'transfer-editor',
    auditDir: join(home, 'reader-audit'),
    mounts: [
      {
        id: 'skills',
        path: image,
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath: join(reader, 'policy.json'),
        agents: ['transfer-editor'],
        principal: 'box:reader'
      }
    ]
  });
  const hits = await ask(
    mcp,
    cfg,
    {
      cwd: readerHome,
      env: { ...env, HOME: readerHome, USERPROFILE: readerHome }
    },
    questions
  );
  for (const { rule, query, hit } of hits) {
    assert(
      hit.excerpt.startsWith('source: skills/' + rule + '/SKILL.md\n'),
      'Wrong source for ' + rule
    );
    assert(
      hit.excerpt.toLowerCase().includes(query),
      rule + ' did not retrieve its expected heading'
    );
  }
  return hits;
}

// Match the live top hit to the independently replayed, published receipt.
// Only fixed guide questions go to MCP. No user path enters an audit record.
export async function explain(rules) {
  try {
    const questions = Object.fromEntries(
      rules.map((name) => {
        assert(Object.hasOwn(engine.rules, name));
        return [name, engine.rules[name]];
      })
    );
    const pinned = load(join(artifact, 'pins.json')).scopes.skills;
    const hits = await search(artifact, questions);
    return hits.map(({ rule, query, hit }) => {
      assert.equal(hit.objectId, check(artifact, rule, pinned, false));
      const { receiptId } = load(join(artifact, rule + '.verify.json'));
      const { bundleSha256 } = load(join(artifact, rule + '.cite.json'));
      return {
        rule,
        query,
        excerpt: hit.excerpt,
        objectId: hit.objectId,
        publishedReceipt: receiptId,
        bundleSha256,
        stateRoot: pinned.stateRoot
      };
    });
  } finally {
    cleanup();
  }
}

if (direct)
  try {
    const initial = mode === '--record' ? null : audit(artifact);
    if (mode !== '--verify') {
      const { reader, image, measured } = await buildAndQuery();
      if (mode === '--record') {
        // Copy only named public artifacts. Config, audit logs and publisher home stay local.
        const names = ['skills.v5', 'pins.json', 'policy.json', 'export-report.json'];
        for (const rule of Object.keys(engine.rules)) {
          for (const kind of ['receipt', 'verify', 'cite']) names.push(rule + '.' + kind + '.json');
        }
        fs.mkdirSync(artifact, { recursive: true });
        for (const name of names) fs.copyFileSync(join(reader, name), join(artifact, name));
      } else {
        assert(
          fs.readFileSync(image).equals(fs.readFileSync(join(artifact, 'skills.v5'))),
          'Image bytes changed'
        );
        assert.deepEqual(measured.ids, initial.ids);
      }
    }
    console.log('PASS', mode);
  } finally {
    cleanup();
  }

function cleanup() {
  const actual = fs.realpathSync(home);
  if (
    actual === home &&
    dirname(actual) === fs.realpathSync(work) &&
    !fs.lstatSync(home).isSymbolicLink()
  ) {
    fs.rmSync(actual, { recursive: true, force: true, maxRetries: 3 });
  }
}
