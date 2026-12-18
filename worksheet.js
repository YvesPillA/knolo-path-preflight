// Keep the page usable from a local directory with no server or build step.
(() => {
  'use strict';
  const P = globalThis.PathPreflight;
  const el = (id) => document.getElementById(id);
  const text = (id, value) => {
    el(id).textContent = value;
  };
  const labels = { exact: 'Exact', ascii: 'ASCII case', nfc: 'NFC', combined: 'NFC + ASCII' };
  const detail = {
    exact: 'Compare each component exactly as supplied.',
    ascii: 'Fold capital A through Z to lowercase. Leave all other characters alone.',
    nfc: 'Apply Unicode canonical composition to each component. Preserve case.',
    combined: 'Compose each component with NFC, then fold capital A through Z to lowercase.'
  };
  const reasons = {
    overlap: 'Two files would share one name.',
    prefix: 'A file blocks a folder.',
    merge: 'Two folder spellings would merge.',
    duplicate: 'The same path appears twice.'
  };
  const titles = { hold: 'Hold', review: 'Review', clear: 'Clear' };
  let example = 'studio',
    policy = 'combined',
    index = 0,
    results = [];
  const buttons = {};
  for (const name of P.policies) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = labels[name];
    b.appendChild(document.createElement('span'));
    b.addEventListener('click', () => {
      policy = name;
      index = 0;
      render();
    });
    el('policies').appendChild(b);
    buttons[name] = b;
  }

  function render() {
    for (const name of P.policies) {
      const button = buttons[name];
      button.setAttribute('aria-pressed', String(name === policy));
      const state = results.find((r) => r.policy === name)?.status;
      const badge = button.querySelector('span');
      badge.textContent = titles[state] || '—';
      badge.dataset.state = state || 'invalid';
    }
    text('policy-name', labels[policy]);
    text('policy-detail', detail[policy]);
    const current = results.find((r) => r.policy === policy);
    const list = current?.findings || [];
    const hit = list[index];
    const title = current ? titles[current.status] : 'Check input';
    text('decision', list.length > 1 ? title + ' · ' + list.length + ' findings' : title);
    el('decision').dataset.state = current?.status || 'invalid';
    el('diagram').hidden = !hit;
    el('guide').hidden = !hit;
    el('proof-link').hidden = !hit;
    el('next').hidden = list.length < 2;
    el('inspect').hidden = !hit;
    el('points').replaceChildren();
    if (!hit) {
      text(
        'reason',
        current ? 'No conflict under this rule.' : 'Correct the file list to continue.'
      );
      text(
        'action',
        current ? 'Check the receiver’s comparison rules before sending the files.' : ''
      );
      for (const id of ['left', 'right', 'target', 'left-row', 'right-row']) text(id, '');
      return;
    }
    text('reason', reasons[hit.rule]);
    text('action', P.rules[hit.rule].action);
    text('target', hit.destination);
    text('next', 'Next finding (' + (index + 1) + ' of ' + list.length + ')');
    el('guide').href = 'skills/' + hit.rule + '/SKILL.md';
    el('proof-link').href = 'evidence/' + hit.rule + '.verify.json';
    hit.paths.forEach((path, i) => {
      const side = i === 0 ? 'left' : 'right';
      text(side + '-row', 'Row ' + hit.rows[i]);
      text(side, path);
      const row = document.createElement('div');
      row.className = 'points';
      row.textContent =
        'Row ' +
        hit.rows[i] +
        '    ' +
        Array.from(
          path,
          (ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')
        ).join(' ');
      el('points').appendChild(row);
    });
  }

  function evaluate() {
    index = 0;
    results = [];
    text('error', '');
    try {
      const src = el('paths').value;
      const paths = P.lines(src);
      if (src.length > 65536 || paths.length > 2000)
        throw Error('Use the CLI for more than 2,000 rows or 65,536 UTF-16 units.');
      results = P.compare(paths).results;
      for (const r of results)
        r.findings.sort((a, b) => Number(a.rule === 'merge') - Number(b.rule === 'merge'));
    } catch (e) {
      text('error', e.message);
    }
    el('error').hidden = !el('error').textContent;
    render();
  }

  function select(name) {
    const item = Array.from(el('example').options).find((o) => o.value === name);
    item.selected = true;
  }
  function choose(name) {
    example = name;
    select(name);
    el('paths').value = P.samples[name].join('\n');
    policy = 'combined';
    evaluate();
  }
  el('next').addEventListener('click', () => {
    index = (index + 1) % results.find((r) => r.policy === policy).findings.length;
    render();
  });
  el('paths').addEventListener('input', () => {
    select('custom');
    evaluate();
  });
  el('example').addEventListener('change', (e) => choose(e.target.value));
  el('reset').addEventListener('click', () => choose(example));
  choose(example);
})();
