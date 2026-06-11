'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isReferenced, unscoped, analyze } = require('../src/core.js');

test('isReferenced matches a bare import but not a different package', () => {
  assert.equal(isReferenced('lodash', "import x from 'lodash'"), true);
  assert.equal(isReferenced('lodash', "import x from 'lodash-es'"), false); // boundary
  assert.equal(isReferenced('lodash', "require('lodash')"), true);
});

test('isReferenced handles subpath, dynamic and type-only imports', () => {
  assert.equal(isReferenced('lodash', "import { fp } from 'lodash/fp'"), true);   // subpath
  assert.equal(isReferenced('chalk', "const c = await import('chalk')"), true);   // dynamic
  assert.equal(isReferenced('react', "import type { FC } from 'react'"), true);   // type-only
});

test('isReferenced handles scoped names and their subpaths', () => {
  assert.equal(isReferenced('@scope/pkg', "from '@scope/pkg'"), true);
  assert.equal(isReferenced('@scope/pkg', "from '@scope/pkg/sub'"), true);
  assert.equal(isReferenced('@scope/pkg', "from '@scope/pkgother'"), false);
  assert.equal(isReferenced('@scope/pkg', "from '@other/pkg'"), false); // tail not matched
});

test('unscoped returns the bin-ish tail', () => {
  assert.equal(unscoped('typescript'), 'typescript');
  assert.equal(unscoped('@scope/foo'), 'foo');
});

const manifest = {
  name: 'demo',
  dependencies: { chalk: '^5', lodash: '^4', 'left-pad': '^1', '@types/node': '^20' },
  devDependencies: { eslint: '^8', rimraf: '^5', typescript: '^5' },
  scripts: { clean: 'rimraf dist', build: 'tsc -p .' },
};

test('analyze: flags only the dependency referenced nowhere', () => {
  const corpus = "import chalk from 'chalk';\nimport { debounce } from 'lodash/fp';";
  const result = analyze({ manifest, corpus, binMap: {} }, {});
  assert.deepEqual(result.unused.map((u) => u.name), ['left-pad']);
  assert.equal(result.checked, 3);       // chalk, lodash, left-pad (@types skipped)
  assert.equal(result.skippedTypes, 1);  // @types/node
});

test('analyze: @types/* skipped by default, included with includeTypes', () => {
  const r1 = analyze({ manifest, corpus: '', binMap: {} }, {});
  assert.ok(!r1.unused.some((u) => u.name === '@types/node'));
  const r2 = analyze({ manifest, corpus: '', binMap: {} }, { includeTypes: true });
  assert.ok(r2.unused.some((u) => u.name === '@types/node'));
});

test('analyze: --dev pulls in devDependencies; scripts + bins count as used', () => {
  const corpus = "import chalk from 'chalk'; import _ from 'lodash';";
  // typescript is used via its `tsc` bin appearing in the build script
  const binMap = { typescript: ['tsc', 'tsserver'] };
  const result = analyze({ manifest, corpus, binMap }, { dev: true });
  const unused = result.unused.map((u) => u.name);
  assert.ok(unused.includes('left-pad'));    // dep, referenced nowhere
  assert.ok(unused.includes('eslint'));      // devDep, referenced nowhere either
  assert.ok(!unused.includes('rimraf'));     // 'rimraf' appears in the clean script
  assert.ok(!unused.includes('typescript')); // 'tsc' bin appears in the build script
});

test('analyze: a devDep referenced nowhere (no script, no bin) is flagged with --dev', () => {
  const m = {
    dependencies: {},
    devDependencies: { eslint: '^8' },
    scripts: { test: 'node --test' }, // no eslint reference anywhere
  };
  const flagged = analyze({ manifest: m, corpus: '', binMap: {} }, { dev: true });
  assert.deepEqual(flagged.unused.map((u) => u.name), ['eslint']);
  const skipped = analyze({ manifest: m, corpus: '', binMap: {} }, { dev: false });
  assert.equal(skipped.unused.length, 0); // devDeps not checked without --dev
});

test('analyze: clean project reports nothing', () => {
  const corpus = "import chalk from 'chalk'; import lp from 'left-pad'; import _ from 'lodash';";
  const result = analyze({ manifest, corpus, binMap: {} }, {});
  assert.equal(result.unused.length, 0);
});
