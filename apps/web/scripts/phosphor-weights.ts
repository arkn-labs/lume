import type { Plugin } from 'vite';

/*
 * Phosphor ships every icon in six weights: each `dist/defs/<Name>.es.js` is one
 * `new Map([["bold", …], ["duotone", …], ["fill", …], ["light", …], ["regular", …], ["thin", …]])`,
 * and the icon picks one at render. The office draws `regular` (and `fill` on the composer's stop
 * button), so the build drops the other entries: the icon chunk loads on every page.
 * `AppIcon` in src/components/ui/icons.ts narrows `weight` to the same list, so a weight the build
 * removed fails typecheck instead of drawing an empty icon.
 */

const defsFile = /@phosphor-icons[\\/]react[\\/]dist[\\/]defs[\\/][^\\/]+\.es\.js$/;

/** The Map's entries outside `keep` removed from a Phosphor defs module; the code unchanged when its shape is not the expected one. */
export function keepPhosphorWeights(code: string, keep: ReadonlySet<string>): string {
  const marker = code.indexOf('new Map([');
  if (marker < 0) return code;
  const open = marker + 'new Map('.length;
  const entries: Array<{ from: number; to: number; weight: string }> = [];
  let depth = 0;
  let quote = '';
  let entryStart = -1;
  let close = -1;
  // Walk the array literal by brackets, skipping strings (path data, attribute names).
  for (let i = open; i < code.length; i++) {
    const char = code[i];
    if (quote) {
      if (char === '\\') i++;
      else if (char === quote) quote = '';
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '[' || char === '(' || char === '{') {
      depth++;
      if (depth === 2 && char === '[') entryStart = i;
    } else if (char === ']' || char === ')' || char === '}') {
      depth--;
      if (depth === 1 && char === ']' && entryStart >= 0) {
        const weight = /^\[\s*"(\w+)"/.exec(code.slice(entryStart, i + 1))?.[1] ?? '';
        entries.push({ from: entryStart, to: i + 1, weight });
        entryStart = -1;
      }
      if (depth === 0) { close = i; break; }
    }
  }
  const kept = entries.filter((entry) => keep.has(entry.weight));
  if (close < 0 || !kept.some((entry) => entry.weight === 'regular') || kept.length === entries.length) return code;
  return code.slice(0, open + 1) + kept.map((entry) => code.slice(entry.from, entry.to)).join(',') + code.slice(close);
}

export function phosphorWeights(keep: readonly string[]): Plugin {
  const weights = new Set(keep);
  return {
    name: 'k5:phosphor-weights',
    transform(code, id) {
      if (!defsFile.test(id.split('?')[0])) return null;
      const trimmed = keepPhosphorWeights(code, weights);
      return trimmed === code ? null : { code: trimmed, map: null };
    },
  };
}
