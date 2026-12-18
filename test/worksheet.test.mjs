import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function sheet() {
  const { document, Event } = parseHTML(read('index.html'));
  const scope = vm.createContext({ document });
  for (const file of ['policy.js', 'worksheet.js']) vm.runInContext(read(file), scope);
  const get = (id) => document.getElementById(id);
  const enter = (paths) => {
    get('paths').value = paths;
    get('paths').dispatchEvent(new Event('input'));
  };
  const example = (i) => {
    get('example').options[i].selected = true;
    get('example').dispatchEvent(new Event('change'));
  };
  return { document, get, enter, example };
}
test('worksheet starts with a pair whose accent encodings are visible on demand', () => {
  const { get } = sheet();
  assert.equal(get('decision').textContent, 'Hold');
  assert.match(get('points').textContent, /U\+00E9/);
  assert.match(get('points').textContent, /U\+0065 U\+0301/);
  const buttons = get('policies').querySelectorAll('button');
  assert.deepEqual(
    [...buttons].map((b) => b.querySelector('span').textContent),
    ['Clear', 'Clear', 'Clear', 'Hold']
  );
  buttons[1].click();
  assert(get('diagram').hidden);
  assert.equal(get('decision').textContent, 'Clear');
  buttons[3].click();
  assert.equal(get('target').textContent, 'mix/take-é.wav');
});
test('all examples, source links, finding navigation, editing and reset work offline', () => {
  const { get, enter, example } = sheet();
  for (const [i, name] of ['overlap', 'prefix', 'merge', 'duplicate'].entries()) {
    example(i);
    assert.equal(get('guide').getAttribute('href'), 'skills/' + name + '/SKILL.md');
    for (const id of ['guide', 'proof-link']) {
      assert(existsSync(new URL('../' + get(id).getAttribute('href'), import.meta.url)));
    }
  }
  example(4);
  assert.equal(get('decision').textContent, 'Clear');
  enter('a\nA\nb\nb/q');
  assert.equal(get('example').value, 'custom');
  assert.equal(get('next').hidden, false);
  assert.equal(get('target').textContent, 'a');
  get('next').click();
  assert.equal(get('target').textContent, 'b');
  get('next').click();
  assert.equal(get('target').textContent, 'a');
  get('reset').click();
  assert.equal(get('decision').textContent, 'Clear');
});
test('bad input cannot retain a stale verdict and paths render as text', () => {
  const { document, get, enter } = sheet();
  enter('<em>Take.wav\n<em>take.wav');
  assert.equal(document.querySelector('em'), null);
  assert.equal(get('target').textContent, '<em>take.wav');
  for (const bad of ['a//b', '', 'x'.repeat(65537), 'a\n'.repeat(2001)]) {
    enter(bad);
    assert.equal(get('decision').textContent, 'Check input');
    assert(get('diagram').hidden);
    assert.equal(get('left').textContent, '');
    assert(!get('error').hidden);
    assert(get('guide').hidden);
  }
  enter('foo\nbar');
  assert(get('error').hidden);
  assert.equal(get('decision').textContent, 'Clear');
});
