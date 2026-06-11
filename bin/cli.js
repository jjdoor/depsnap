#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const core = require('../src/core.js');
const report = require('../src/report.js');

const VERSION = require('../package.json').version;

// ----- tiny color helpers (no dep) -----
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const col = (code, s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
const COLORS = {
  red: (s) => col('31', s), green: (s) => col('32', s), yellow: (s) => col('33', s),
  cyan: (s) => col('36', s), dim: (s) => col('2', s), bold: (s) => col('1', s),
};
const red = COLORS.red;

const HELP = `${COLORS.bold('depsnap')} — find unused dependencies. Conservative, zero-config, zero deps.

Scans your source, config and npm scripts for any reference to each declared
dependency. It only flags a package when its name appears ${COLORS.bold('nowhere')} — so every
result is high-confidence removable. (For imported-but-unused detection, use Knip.)

${COLORS.bold('Usage')}
  depsnap                 check ./package.json against this project
  depsnap path/to/pkg     check a project in another directory
  depsnap --dev           also check devDependencies
  depsnap --format json   machine-readable output

${COLORS.bold('Options')}
  --dev               also check devDependencies (default: dependencies only)
  --include-types     also check @types/* packages (default: skipped — they're
                      type stubs with no import)
  --format text|json  output format (default: text)
  -v, --version
  -h, --help

${COLORS.bold('Exit')}  0 nothing unused · 1 unused found · 2 error
`;

function fail(msg) {
  process.stderr.write(red(`depsnap: ${msg}\n`));
  process.exit(2);
}

function flag(args, name) {
  const i = args.indexOf(name);
  return i !== -1 ? args[i + 1] : undefined;
}
function has(args, name) { return args.includes(name); }

const IGNORE_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'coverage', 'out',
  '.next', '.nuxt', '.output', '.cache', '.svelte-kit', '.turbo', 'vendor',
]);
const SCAN_EXT = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.cts', '.mts',
  '.vue', '.svelte', '.astro', '.json', '.yaml', '.yml', '.html',
]);
// package.json + lockfiles list every dependency by name — scanning them would
// make everything look "used". Never put them in the corpus.
const EXCLUDE_FILES = new Set([
  'package.json', 'package-lock.json', 'npm-shrinkwrap.json',
  'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb',
]);
const MAX_FILE = 1024 * 1024; // 1 MB per file

function shouldScan(basename) {
  if (EXCLUDE_FILES.has(basename)) return false;
  const ext = path.extname(basename).toLowerCase();
  if (SCAN_EXT.has(ext)) return true;
  // dotfile configs: .babelrc, .eslintrc, .prettierrc, etc.
  return basename.startsWith('.') && !basename.includes('.lock');
}

function collectCorpus(dir) {
  const parts = [];
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!IGNORE_DIRS.has(e.name)) walk(full);
      } else if (e.isFile() && shouldScan(e.name)) {
        try {
          if (fs.statSync(full).size > MAX_FILE) continue;
          parts.push(fs.readFileSync(full, 'utf8'));
        } catch { /* unreadable — skip */ }
      }
    }
  };
  walk(dir);
  return parts.join('\n');
}

function readBinMap(rootDir, names) {
  const map = {};
  for (const name of names) {
    try {
      const pj = JSON.parse(fs.readFileSync(path.join(rootDir, 'node_modules', name, 'package.json'), 'utf8'));
      if (typeof pj.bin === 'string') map[name] = [core.unscoped(name)];
      else if (pj.bin && typeof pj.bin === 'object') map[name] = Object.keys(pj.bin);
    } catch { /* not installed or no bin */ }
  }
  return map;
}

function main() {
  const args = process.argv.slice(2);
  if (has(args, '-h') || has(args, '--help')) { process.stdout.write(HELP); process.exit(0); }
  if (has(args, '-v') || has(args, '--version')) { process.stdout.write(VERSION + '\n'); process.exit(0); }

  const format = flag(args, '--format') || 'text';
  if (!['text', 'json'].includes(format)) fail('--format must be text or json');
  const opts = { dev: has(args, '--dev'), includeTypes: has(args, '--include-types') };

  const positional = args.find((a) => !a.startsWith('--')
    && args[args.indexOf(a) - 1] !== '--format');
  const target = positional ? path.resolve(positional) : process.cwd();

  const pkgPath = path.join(target, 'package.json');
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') fail(`no package.json found in ${target}`);
    fail(`could not read ${pkgPath}: ${e.message}`);
  }

  const names = Object.keys(manifest.dependencies || {})
    .concat(opts.dev ? Object.keys(manifest.devDependencies || {}) : []);
  const binMap = readBinMap(target, names);
  const corpus = collectCorpus(target);

  const result = core.analyze({ manifest, corpus, binMap }, opts);
  const name = manifest.name || path.basename(target);

  if (format === 'json') {
    process.stdout.write(report.formatJson(result, name) + '\n');
  } else {
    process.stdout.write(report.formatText(result, name, useColor ? COLORS : report.PLAIN) + '\n');
  }
  process.exit(result.unused.length > 0 ? 1 : 0);
}

main();
