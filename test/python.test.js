'use strict';
// Every expression in expected.json was evaluated by real CPython; see generate.py.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const py = require('..');

const file = process.env.EXPECTED || path.join(__dirname, 'expected.json');
const { python, cases } = JSON.parse(fs.readFileSync(file, 'utf8'));
const run = (src) => new Function('py', `with(py){return (${src})}`)(py);

// JS cannot tell 2.0 from 2, so whole floats compare as ints.
const plain = (s) => s.replace(/(?<![\d.])(\d+)\.0(?![\d])/g, '$1').replace(/(?<![\w.])-0(?![\w.])/g, '0');

function outcome(src) {
  const write = process.stdout.write;
  process.stdout.write = () => true;
  try { return py.repr(run(src)); } catch (e) { return `!${e.name}: ${e.message}`; } finally { process.stdout.write = write; }
}

test(`matches CPython ${python} on ${cases.length} expressions`, () => {
  const bad = [];
  for (const [src, want] of cases) {
    const got = outcome(src);
    if (plain(got) !== plain(want)) bad.push(`${src}\n    python: ${want}\n    js:     ${got}`);
  }
  assert.ok(!bad.length, `${bad.length} differ:\n${bad.slice(0, Number(process.env.SHOW || 60)).join('\n')}`);
});
