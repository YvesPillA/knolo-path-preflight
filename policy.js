// Shared by the offline worksheet and the CLI. Paths are data, never opened.
(function (root) {
  'use strict';
  const policies = Object.freeze(['exact', 'ascii', 'nfc', 'combined']);
  const rules = Object.freeze({
    contract: {
      query: 'unknown destination contract',
      action: 'Ask which name comparison rules the receiver uses.'
    },
    duplicate: {
      query: 'repeated manifest row',
      action: 'Check the inventory IDs and contents before dropping a repeated row.'
    },
    overlap: {
      query: 'two file names collide',
      action: 'Assign distinct basenames and update references before delivery.'
    },
    prefix: {
      query: 'file occupies folder prefix',
      action: 'Move the file or rename the folder and all affected references.'
    },
    merge: {
      query: 'folders coalesce distinct children',
      action: 'Confirm that the two folders may share one destination.'
    }
  });
  const keys = Object.freeze({
    exact: (s) => s,
    ascii: (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase()),
    nfc: (s) => s.normalize('NFC'),
    combined: (s) => keys.ascii(keys.nfc(s))
  });

  function validate(paths) {
    if (!Array.isArray(paths) || paths.length < 1) throw Error('Supply at least one file path.');
    for (const [i, path] of paths.entries()) {
      const problem = (msg) => {
        throw Error('Row ' + (i + 1) + '. ' + msg);
      };
      if (typeof path !== 'string' || !path || !path.isWellFormed())
        problem('Expected a nonempty Unicode path.');
      if (/[\x00-\x1f\x7f\\]/u.test(path)) problem('Use / separators and omit control characters.');
      if (/^[A-Za-z]:/.test(path) || path.startsWith('\uFEFF'))
        problem('Use relative paths without a drive or byte order mark.');
      if (path.split('/').some((s) => !s || s === '.' || s === '..'))
        problem('Remove empty, dot or parent components.');
    }
  }

  // A node needs only two distinct spellings per role to exhibit a conflict.
  // Keep the first two exact duplicates separately, even if a third spelling joins.
  function inspect(paths, policy) {
    validate(paths);
    if (!policies.includes(policy))
      throw Error('Select exact, ascii, nfc or combined as the destination policy.');
    const key = keys[policy];
    const root = new Map();
    const seen = new Map();
    const nodes = [];
    const findings = [];
    const report = (rule, destination, first, second) => {
      findings.push({
        rule,
        destination,
        rows: [first, second],
        paths: [paths[first - 1], paths[second - 1]]
      });
    };
    for (let i = 0; i < paths.length; i++) {
      const row = i + 1,
        path = paths[i];
      if (seen.has(path)) {
        const first = seen.get(path);
        if (first) report('duplicate', path.split('/').map(key).join('/'), first, row);
        seen.set(path, 0);
        continue;
      }
      seen.set(path, row);
      let children = root;
      const parts = path.split('/');
      for (let j = 0; j < parts.length; j++) {
        const part = parts[j],
          name = key(part);
        if (!children.has(name)) {
          const node = { depth: j + 1, children: new Map(), leaf: 0, second: 0, dir: 0, alias: 0 };
          children.set(name, node);
          nodes.push(node);
        }
        const node = children.get(name);
        if (j + 1 === parts.length) {
          if (!node.leaf) node.leaf = row;
          else if (!node.second) node.second = row;
        } else if (!node.dir) {
          node.dir = row;
          node.spelling = part;
        } else if (!node.alias && node.spelling !== part) {
          node.alias = row;
        }
        children = node.children;
      }
    }
    for (const node of nodes) {
      if (!node.second && !node.alias && !(node.leaf && node.dir)) continue;
      const dst = paths[(node.leaf || node.dir) - 1]
        .split('/')
        .slice(0, node.depth)
        .map(key)
        .join('/');
      if (node.second) report('overlap', dst, node.leaf, node.second);
      if (node.leaf && node.dir) report('prefix', dst, node.leaf, node.dir);
      if (node.alias) report('merge', dst, node.dir, node.alias);
    }
    const blocked = findings.some((f) => f.rule !== 'merge');
    return {
      policy,
      entries: paths.length,
      status: blocked ? 'hold' : findings.length ? 'review' : 'clear',
      findings,
      actions: [...new Set(findings.map((f) => f.rule))].map((rule) => ({ rule, ...rules[rule] }))
    };
  }

  function compare(paths) {
    const results = policies.map((policy) => inspect(paths, policy));
    return { status: 'ask', action: rules.contract, results };
  }
  function lines(input) {
    const rows = input.split(/\r?\n/);
    if (rows.at(-1) === '') rows.pop();
    return rows;
  }
  const samples = Object.freeze({
    studio: ['Mix/Take-é.wav', 'Mix/take-e\u0301.wav'],
    prefix: ['Cover', 'cover/front.png', 'cover/back.png'],
    merge: ['FX/room.wav', 'fx/wind.wav'],
    repeated: ['Notes/cue.txt', 'Notes/cue.txt'],
    fixed: ['Mix/Take-é-main.wav', 'Mix/take-e\u0301-alt.wav']
  });
  const api = { inspect, compare, policies, rules, lines, samples };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PathPreflight = api;
})(globalThis);
