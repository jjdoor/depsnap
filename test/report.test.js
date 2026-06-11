'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('../src/core.js');
const { formatText, formatJson } = require('../src/report.js');

const manifest = {
  name: 'demo',
  dependencies: { chalk: '^5', 'left-pad': '^1', '@types/node': '^20' },
};

function result() {
  return analyze({ manifest, corpus: "import chalk from 'chalk'", binMap: {} }, {});
}

test('formatText names the unused dep, the count, and the skipped types', () => {
  const out = formatText(result(), 'demo');
  assert.match(out, /1 unused dependency in demo/);
  assert.match(out, /● left-pad\s+dependencies\s+no import or script reference/);
  assert.match(out, /1 @types\/\* skipped/);
});

test('formatText reports an all-clear cleanly', () => {
  const clean = analyze({ manifest, corpus: "import chalk from 'chalk'; import lp from 'left-pad'", binMap: {} }, {});
  const out = formatText(clean, 'demo');
  assert.match(out, /✓ depsnap — no unused dependencies in demo/);
});

test('formatJson carries package, counts and the unused list', () => {
  const parsed = JSON.parse(formatJson(result(), 'demo'));
  assert.equal(parsed.package, 'demo');
  assert.equal(parsed.checked, 2);          // chalk (used) + left-pad (unused); @types/node skipped
  assert.equal(parsed.skippedTypes, 1);
  assert.equal(parsed.unusedCount, 1);
  assert.equal(parsed.unused[0].name, 'left-pad');
  assert.equal(parsed.unused[0].section, 'dependencies');
});
