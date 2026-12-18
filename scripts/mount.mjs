import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

// A real second process sees only the exported image and its allow-list.
export async function ask(executable, config, options, questions) {
  const child = spawn(process.execPath, [executable, '--config', config], {
    ...options,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });
  const done = once(child, 'close');
  const stream = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const messages = stream[Symbol.asyncIterator]();
  const watchdog = setTimeout(() => child.kill(), 45000);
  let id = 0,
    errors = '';
  child.stderr.setEncoding('utf8').on('data', (s) => {
    errors += s;
  });
  child.stdin.on('error', (error) => {
    errors += error.message;
  });
  const send = (obj) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\n');
  async function request(method, params) {
    send({ id: ++id, method, params });
    for (;;) {
      const next = await messages.next();
      if (next.done) throw Error('MCP stopped during ' + method + ' ' + errors);
      const response = JSON.parse(next.value);
      if (response.id !== id) continue;
      if (response.error) throw Error(JSON.stringify(response.error));
      const result = response.result;
      if (result.isError) throw Error(JSON.stringify(result.content));
      return result;
    }
  }
  try {
    await request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'path-preflight', version: '1.0.0' }
    });
    send({ method: 'notifications/initialized' });
    const records = [];
    for (const [rule, { query }] of Object.entries(questions)) {
      const reply = await request('tools/call', {
        name: 'knolo_search',
        arguments: { query, limit: 1 }
      });
      const payload =
        reply.structuredContent ?? JSON.parse(reply.content.find((p) => p.type === 'text').text);
      const hit = payload.hits[0];
      if (!hit || !hit.receiptId) throw Error('Missing result for ' + rule);
      records.push({ rule, query, hit });
    }
    return records;
  } finally {
    child.stdin.end();
    const stop = setTimeout(() => child.kill(), 1200);
    await done;
    clearTimeout(stop);
    clearTimeout(watchdog);
    stream.close();
  }
}
