import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { keepPhosphorWeights } from '../scripts/phosphor-weights';

const require = createRequire(import.meta.url);
const defs = join(dirname(require.resolve('@phosphor-icons/react/package.json')), 'dist', 'defs');
const keep = new Set(['regular', 'fill']);

/** The weights a defs module's Map holds once it runs, with React stubbed. */
function weightsOf(code: string): string[] {
  const body = code
    .replace(/^import \* as (\w+) from "react";/m, 'const $1 = { createElement: () => null, Fragment: null };')
    .replace(/export \{\s*(\w+) as default\s*\};?\s*$/, 'return $1;');
  return [...(new Function(body)() as Map<string, unknown>).keys()].sort();
}

test('every Phosphor icon keeps only the regular and fill weights, and still runs', () => {
  const files = readdirSync(defs).filter((name) => name.endsWith('.es.js'));
  assert.ok(files.length > 1000);
  for (const name of files) {
    const code = readFileSync(join(defs, name), 'utf8');
    assert.deepEqual(weightsOf(code), ['bold', 'duotone', 'fill', 'light', 'regular', 'thin'], name);
    const trimmed = keepPhosphorWeights(code, keep);
    assert.deepEqual(weightsOf(trimmed), ['fill', 'regular'], name);
    assert.ok(trimmed.length < code.length / 2, name);
  }
});

test('a module of another shape stays as it is', () => {
  const other = 'export const weights = new Map([["bold", 1]]);';
  assert.equal(keepPhosphorWeights(other, keep), other);
  assert.equal(keepPhosphorWeights('export default 1;', keep), 'export default 1;');
});
