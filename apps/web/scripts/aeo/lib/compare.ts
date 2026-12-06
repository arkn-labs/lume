import fs from "node:fs";
import type { ScoreResults } from "./types";

function parseRatio(value?: string): { num: number; den: number; pct: number } {
  if (!value) return { num: 0, den: 0, pct: 0 };
  const m = value.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return { num: 0, den: 0, pct: 0 };
  const num = Number.parseInt(m[1], 10);
  const den = Number.parseInt(m[2], 10);
  return { num, den, pct: den > 0 ? (100 * num) / den : 0 };
}

function fmtDelta(before: number, after: number, suffix = "%"): string {
  const diff = after - before;
  const sign = diff > 0 ? "+" : "";
  return `${before.toFixed(1)}${suffix} -> ${after.toFixed(1)}${suffix} (${sign}${diff.toFixed(1)}${suffix})`;
}

export interface RunComparison {
  brand: string;
  baselineFile: string;
  currentFile: string;
  baselineAnswers: number;
  currentAnswers: number;
  mentioned: string;
  cited: string;
  recommended: string;
  firstPlace: string;
  changedPrompts: Array<{
    key: string;
    before: string;
    after: string;
  }>;
}

export function compareResults(baselinePath: string, currentPath: string): RunComparison {
  const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf-8")) as ScoreResults;
  const current = JSON.parse(fs.readFileSync(currentPath, "utf-8")) as ScoreResults;

  const bNamed = parseRatio(baseline.summary.brand_named);
  const cNamed = parseRatio(current.summary.brand_named);
  const bCited = parseRatio(baseline.summary.own_site_cited);
  const cCited = parseRatio(current.summary.own_site_cited);
  const bRec = parseRatio(baseline.summary.brand_recommended);
  const cRec = parseRatio(current.summary.brand_recommended);
  const bFirst = parseRatio(baseline.summary.brand_recommended_first);
  const cFirst = parseRatio(current.summary.brand_recommended_first);

  const labelOf = (r: ScoreResults["answers"][number]): string =>
    r.label ?? (r.brand_named ? "mentioned" : "not_named");

  const baseMap = new Map<string, string>();
  for (const r of baseline.answers) {
    if (r.isBranded) continue;
    baseMap.set(`${r.engine}/${r.id}`, labelOf(r));
  }

  const changedPrompts: RunComparison["changedPrompts"] = [];
  for (const r of current.answers) {
    if (r.isBranded) continue;
    const key = `${r.engine}/${r.id}`;
    const before = baseMap.get(key);
    const after = labelOf(r);
    if (before && before !== after) {
      changedPrompts.push({ key, before, after });
    }
  }

  return {
    brand: current.brand,
    baselineFile: baselinePath,
    currentFile: currentPath,
    baselineAnswers: baseline.summary.answers,
    currentAnswers: current.summary.answers,
    mentioned: fmtDelta(bNamed.pct, cNamed.pct),
    cited: fmtDelta(bCited.pct, cCited.pct),
    recommended:
      bRec.den > 0 && cRec.den > 0
        ? fmtDelta(bRec.pct, cRec.pct)
        : "n/a (fill 'recommended' lists in both runs)",
    firstPlace:
      bFirst.den > 0 && cFirst.den > 0
        ? fmtDelta(bFirst.pct, cFirst.pct)
        : "n/a (fill 'recommended' lists in both runs)",
    changedPrompts,
  };
}
