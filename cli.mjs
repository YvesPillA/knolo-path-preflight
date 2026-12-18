import { readFileSync } from 'node:fs';
import engine from './policy.js';

function inputPaths(bytes, nul) {
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  if (!nul) return engine.lines(text);
  if (!text.endsWith('\0')) throw Error('The last NUL delimiter is missing.');
  return text.slice(0, -1).split('\0');
}

try {
  const args = process.argv.slice(2);
  const flags = new Set();
  let policy;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!['--policy', '--nul', '--demo', '--compare', '--cite'].includes(arg) || flags.has(arg))
      throw Error('Unexpected or repeated option ' + arg);
    flags.add(arg);
    if (arg === '--policy') policy = args[++i];
  }
  const demo = flags.has('--demo'),
    nul = flags.has('--nul'),
    compare = flags.has('--compare');
  if (Boolean(flags.has('--policy')) === compare || (!compare && !policy) || (demo && nul))
    throw Error(
      'Usage: node cli.mjs (--policy exact|ascii|nfc|combined | --compare) [--nul | --demo] [--cite]'
    );
  const paths = demo ? engine.samples.studio : inputPaths(readFileSync(0), nul);
  const result = compare ? engine.compare(paths) : engine.inspect(paths, policy);
  if (flags.has('--cite')) {
    const rules = compare ? ['contract'] : result.actions.map((a) => a.rule);
    result.guides = [];
    if (rules.length) {
      const { explain } = await import('./scripts/replay.mjs');
      result.guides = await explain(rules);
    }
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (!demo && result.status !== 'clear') process.exitCode = 1;
} catch (err) {
  process.stderr.write(err.message + '\n');
  process.exitCode = 2;
}
