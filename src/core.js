'use strict';

/**
 * depsnap core — pure unused-dependency logic. No fs, no spawn, no network.
 *
 * Finds dependencies declared in package.json that are never referenced anywhere
 * in the project's source, config, or scripts. It is deliberately *conservative*:
 * any textual mention of a package name counts as "used", so the bias is always
 * toward NOT flagging a dependency. Every name depsnap returns is high-confidence
 * removable.
 *
 * What this buys you over the classic tools: the things depcheck famously
 * false-positives on — TypeScript type-only imports (`import type {X} from 'y'`),
 * subpath imports (`lodash/fp`), dynamic `import()`, CLIs used only in npm
 * scripts, `@types/*` stubs, peer deps — are all handled here, because a plain
 * boundary-aware name match catches them all without an AST.
 *
 * The trade-off: depsnap won't catch a dependency that's imported but never
 * actually called. That needs full reachability analysis — reach for Knip when
 * you want that. depsnap is the fast, zero-config, zero-dependency first pass.
 */

const TYPES_PREFIX = '@types/';

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Is `name` referenced as a standalone token in `text`? The boundaries stop
 * `lodash` from matching inside `lodash-es`, while still allowing import
 * subpaths like `lodash/fp` and scoped names like `@scope/pkg`.
 * @param {string} name  package name
 * @param {string} text
 */
function isReferenced(name, text) {
  if (!text || !name) return false;
  const re = new RegExp(`(?<![\\w@./-])${escapeRegExp(name)}(?![\\w-])`);
  return re.test(text);
}

// For a package's bin lookup: the unscoped tail (`@scope/foo` -> `foo`).
function unscoped(name) {
  return name.includes('/') ? name.split('/').pop() : name;
}

/**
 * Decide which declared dependencies are unused.
 *
 * @param {object} input  { manifest, corpus, binMap }
 *   - manifest: parsed package.json
 *   - corpus:   concatenated text of all scanned source/config files
 *   - binMap:   { pkgName: [binName, ...] } from node_modules (may be empty)
 * @param {object} opts   { dev, includeTypes }
 * @returns {{unused:Array, checked:number, skippedTypes:number}}
 */
function analyze(input, opts = {}) {
  const manifest = input.manifest || {};
  const corpus = input.corpus || '';
  const binMap = input.binMap || {};
  const scriptsText = Object.values(manifest.scripts || {}).join('\n');

  const sections = [['dependencies', manifest.dependencies || {}]];
  if (opts.dev) sections.push(['devDependencies', manifest.devDependencies || {}]);

  const unused = [];
  let checked = 0;
  let skippedTypes = 0;

  for (const [section, deps] of sections) {
    for (const name of Object.keys(deps)) {
      if (!opts.includeTypes && name.startsWith(TYPES_PREFIX)) { skippedTypes++; continue; }
      checked++;
      const bins = binMap[name] || [];
      const used = isReferenced(name, corpus)
        || isReferenced(name, scriptsText)
        || bins.some((b) => isReferenced(b, scriptsText) || isReferenced(b, corpus));
      if (!used) unused.push({ name, section, version: deps[name] });
    }
  }

  unused.sort((a, b) => a.section.localeCompare(b.section) || a.name.localeCompare(b.name));
  return { unused, checked, skippedTypes };
}

module.exports = { escapeRegExp, isReferenced, unscoped, analyze, TYPES_PREFIX };
