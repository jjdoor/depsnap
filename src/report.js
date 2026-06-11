'use strict';

/** Formatting for depsnap. Pure: result + color palette -> string. */

const PLAIN = {
  red: (s) => s, green: (s) => s, yellow: (s) => s,
  cyan: (s) => s, dim: (s) => s, bold: (s) => s,
};

function pad(s, w) {
  s = String(s);
  return s.length >= w ? s : s + ' '.repeat(w - s.length);
}

/**
 * @param {object} result  output of core.analyze
 * @param {string} [name]  package name (for the header)
 * @param {object} [c]     color palette
 */
function formatText(result, name, c = PLAIN) {
  const { unused, checked, skippedTypes } = result;
  const who = name ? ` in ${name}` : '';

  if (unused.length === 0) {
    const tail = skippedTypes ? c.dim(` (${skippedTypes} @types/* skipped)`) : '';
    return `${c.green('✓')} ${c.bold('depsnap')} — no unused dependencies${who} `
      + `${c.dim(`(${checked} checked)`)}${tail}`;
  }

  const lines = [];
  lines.push(`${c.bold('depsnap')} — ${c.red(String(unused.length))} unused `
    + `${unused.length === 1 ? 'dependency' : 'dependencies'}${who} ${c.dim(`(of ${checked} checked)`)}`);
  lines.push('');

  const nameW = Math.max(...unused.map((u) => u.name.length));
  const secW = Math.max(...unused.map((u) => u.section.length));
  for (const u of unused) {
    lines.push(`  ${c.red('●')} ${c.bold(pad(u.name, nameW))}  `
      + `${c.dim(pad(u.section, secW))}  ${c.dim('no import or script reference')}`);
  }
  lines.push('');
  const skip = skippedTypes ? ` · ${skippedTypes} @types/* skipped` : '';
  lines.push(c.dim(`Verify before removing — depsnap only flags names it found nowhere${skip}.`));
  return lines.join('\n');
}

/** Machine-readable report for CI. */
function formatJson(result, name) {
  return JSON.stringify({
    package: name || null,
    checked: result.checked,
    skippedTypes: result.skippedTypes,
    unusedCount: result.unused.length,
    unused: result.unused,
  }, null, 2);
}

module.exports = { formatText, formatJson, PLAIN };
