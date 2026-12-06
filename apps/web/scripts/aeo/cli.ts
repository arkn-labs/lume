import fs from "node:fs";
import path from "node:path";
import { collectAnswers, detectConfiguredEngines, type SupportedEngine } from "./lib/collect";
import { compareResults } from "./lib/compare";
import { writeOutreachFiles } from "./lib/outreach";
import { generatePastePack } from "./lib/paste-pack";
import { loadPromptsFile, validatePrompts } from "./lib/prompts";
import { scoreAnswers } from "./lib/score";
import { runSiteCheck } from "./lib/site-check";
import type { BrandConfig, ScoreResults } from "./lib/types";

function resolveRepoRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

function getFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function printUsage(): void {
  console.log(`Justisia AEO CLI

Usage: pnpm aeo <command> [options]

Commands:
  site-check        Technical AEO audit (robots.txt, AI crawlers, llms.txt, pricing HTML, sitemap, crawl)
                    Options: --domain <host> --pricing <path> --crawl <n> --out <file>
  validate-prompts  Validate aeo/prompts.md (frozen IDs, banned category terms in problem prompts, branded isolation)
  paste-pack        Generate aeo/paste-pack.md (and aeo/runs/<date>/manual.md when --date is given)
                    Options: --date <YYYY-MM-DD>
  collect           Collect live AI search answers using configured API keys (OpenAI, Gemini, Anthropic, Perplexity)
                    Options: --engines <csv> --date <YYYY-MM-DD> --runs <n> --only <p01,p02> --overwrite
  score             Score answers into aeo/results.json (mentions vs citations vs recommendations)
                    Options: --answers <dir> --out <file>
  outreach          Build aeo/outreach.md and aeo/outreach.json from AI-cited third-party URLs
                    Options: --results <file>
  compare           Compare two scored runs: pnpm aeo compare <baseline.json> <current.json>
`);
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;
  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  const repoRoot = resolveRepoRoot();
  const resolveFromRoot = (p: string) => (path.isAbsolute(p) ? p : path.resolve(repoRoot, p));
  const aeoDir = getFlag(args, "--dir") ? resolveFromRoot(getFlag(args, "--dir")!) : path.join(repoRoot, "aeo");
  const brandPath = path.join(aeoDir, "brand.json");

  switch (command) {
    case "site-check": {
      const brand = fs.existsSync(brandPath)
        ? (JSON.parse(fs.readFileSync(brandPath, "utf-8")) as BrandConfig)
        : undefined;
      const domain = getFlag(args, "--domain") ?? brand?.domain;
      if (!domain) {
        console.error("Missing --domain and no aeo/brand.json found.");
        process.exitCode = 1;
        return;
      }
      const pricingPath = getFlag(args, "--pricing") ?? brand?.pricing_path ?? "/";
      const crawlLimit = Number.parseInt(getFlag(args, "--crawl") ?? "40", 10);
      const outPath = getFlag(args, "--out") ?? path.join(aeoDir, "site-check.json");

      const report = await runSiteCheck({ domain, pricingPath, crawlLimit, outPath });
      console.log(`Saved ${path.relative(repoRoot, outPath)}`);
      console.log(
        `Homepage: HTTP ${report.homepage.status ?? "err"} | ${report.homepage.raw_html_text_chars} raw chars | JSON-LD: ${report.homepage.json_ld_types.join(", ") || "none"}`,
      );
      console.log(
        `llms.txt: ${report.llms_txt.present ? `present (${report.llms_txt.lines} lines)` : `missing (HTTP ${report.llms_txt.status ?? "err"})`}`,
      );
      console.log(
        `Pricing (${pricingPath}): HTTP ${report.pricing_page.status ?? "err"} | raw prices: ${report.pricing_page.prices_in_raw_html.join(", ") || "none"}`,
      );
      console.log(
        `Sitemap: ${report.sitemap.urls_counted} URLs | ${report.sitemap.urls_with_lastmod} with lastmod (${report.sitemap.distinct_lastmod_dates} distinct dates)`,
      );

      if (report.problems.length === 0) {
        console.log("\nNo problems found by automatic checks.");
      } else {
        console.log(`\nProblems found (${report.problems.length}):`);
        for (const p of report.problems) console.log(` - ${p}`);
      }
      if (report.could_not_fetch.length > 0) {
        console.log(`\nCould not fetch (${report.could_not_fetch.length}):`);
        for (const u of report.could_not_fetch) console.log(` - ${u}`);
      }
      console.log(`\nCaveat: ${report.crawler_fetch_caveat}`);
      return;
    }

    case "validate-prompts": {
      if (!fs.existsSync(brandPath)) {
        console.error(`Missing ${brandPath}`);
        process.exitCode = 1;
        return;
      }
      const brand = JSON.parse(fs.readFileSync(brandPath, "utf-8")) as BrandConfig;
      const prompts = loadPromptsFile(path.join(aeoDir, "prompts.md"));
      const result = validatePrompts(prompts, brand);

      console.log(
        `Prompts: ${result.totalPrompts} total (${result.discoveryCount} discovery: ${result.categoryCount} category, ${result.problemCount} problem; ${result.brandedCount} branded)`,
      );
      for (const issue of result.issues) {
        const tag = issue.severity === "error" ? "ERROR" : "WARN ";
        console.log(` [${tag}] ${issue.id} (${issue.rule}): ${issue.message}`);
      }
      if (!result.valid) {
        process.exitCode = 1;
      } else {
        console.log("Prompt set passed all hard validation rules.");
      }
      return;
    }

    case "paste-pack": {
      const date = getFlag(args, "--date");
      const res = generatePastePack({ aeoDir, date });
      console.log(`Generated ${path.relative(repoRoot, res.pastePackPath)} (${res.promptCount} prompts)`);
      if (res.runManualPath) {
        console.log(`Also wrote ${path.relative(repoRoot, res.runManualPath)}`);
      }
      return;
    }

    case "collect": {
      const detected = detectConfiguredEngines();
      const requested = getFlag(args, "--engines")
        ?.split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean) as SupportedEngine[] | undefined;
      const engines = requested?.length ? requested : detected;

      if (engines.length === 0) {
        console.log(
          "No API keys configured (OPENAI_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY, PERPLEXITY_API_KEY).",
        );
        console.log("Use `pnpm aeo paste-pack` to collect answers for free manually or via an agent with web search.");
        return;
      }

      const date = getFlag(args, "--date") ?? new Date().toISOString().slice(0, 10);
      const runs = Number.parseInt(getFlag(args, "--runs") ?? "1", 10);
      const onlyIds = getFlag(args, "--only")
        ?.split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      const overwrite = hasFlag(args, "--overwrite");

      console.log(`Collecting answers for engines [${engines.join(", ")}] into aeo/runs/${date}/ (runs=${runs})...`);
      const res = await collectAnswers({ aeoDir, engines, date, runs, onlyIds, overwrite });
      console.log(`Saved ${res.savedFiles.length} answer file(s); skipped ${res.skippedExisting} existing.`);
      if (res.errors.length > 0) {
        console.log(`Errors (${res.errors.length}):`);
        for (const e of res.errors) console.log(` - ${e.engine}/${e.id} (r${e.run}): ${e.error}`);
        process.exitCode = 1;
      }
      return;
    }

    case "score": {
      const answersDir = getFlag(args, "--answers") ? resolveFromRoot(getFlag(args, "--answers")!) : undefined;
      const outPath = getFlag(args, "--out") ? resolveFromRoot(getFlag(args, "--out")!) : undefined;
      const results = scoreAnswers({ aeoDir, answersDir, outPath });
      const s = results.summary;

      console.log(
        `Discovery answers: ${s.answers} | brand named: ${s.brand_named} | own site cited: ${s.own_site_cited} | named first: ${s.named_first}`,
      );
      console.log(`Recommended lists filled: ${s.recommended_lists_filled}`);
      if (s.brand_recommended) {
        console.log(
          `Brand recommended: ${s.brand_recommended} | first: ${s.brand_recommended_first} | mentioned not recommended: ${s.brand_mentioned_not_recommended}`,
        );
      }
      if (s.by_group.category || s.by_group.problem) {
        console.log("By group (category vs problem):", JSON.stringify(s.by_group));
      }
      console.log("Times named per brand:", JSON.stringify(s.times_named_per_brand));
      if (s.top_cited_third_party_domains.length > 0) {
        console.log(
          "Top third-party domains:",
          s.top_cited_third_party_domains.slice(0, 10).map(([d, c]) => `${d}(${c})`).join(", "),
        );
      }
      if (Object.keys(s.recommended_names_matching_no_tracked_brand).length > 0) {
        console.log(
          "Untracked recommended brands:",
          JSON.stringify(s.recommended_names_matching_no_tracked_brand),
        );
      }
      return;
    }

    case "outreach": {
      const brand = JSON.parse(fs.readFileSync(brandPath, "utf-8")) as BrandConfig;
      const resultsPath = getFlag(args, "--results")
        ? resolveFromRoot(getFlag(args, "--results")!)
        : path.join(aeoDir, "results.json");
      if (!fs.existsSync(resultsPath)) {
        console.error(`Missing ${resultsPath}. Run \`pnpm aeo score\` first.`);
        process.exitCode = 1;
        return;
      }
      const results = JSON.parse(fs.readFileSync(resultsPath, "utf-8")) as ScoreResults;
      const out = writeOutreachFiles(aeoDir, results, brand);
      console.log(
        `Wrote ${path.relative(repoRoot, out.mdPath)} and ${path.relative(repoRoot, out.jsonPath)} (${out.targets.length} third-party targets)`,
      );
      return;
    }

    case "compare": {
      const [baseline, current] = args;
      if (!baseline || !current) {
        console.error("Usage: pnpm aeo compare <baseline.json> <current.json>");
        process.exitCode = 1;
        return;
      }
      const diff = compareResults(resolveFromRoot(baseline), resolveFromRoot(current));
      console.log(`AEO Run Comparison — ${diff.brand}`);
      console.log(`Baseline: ${diff.baselineFile} (${diff.baselineAnswers} answers)`);
      console.log(`Current:  ${diff.currentFile} (${diff.currentAnswers} answers)`);
      console.log(`Mentioned:   ${diff.mentioned}`);
      console.log(`Cited:       ${diff.cited}`);
      console.log(`Recommended: ${diff.recommended}`);
      console.log(`First place: ${diff.firstPlace}`);
      if (diff.changedPrompts.length > 0) {
        console.log(`\nChanged prompts (${diff.changedPrompts.length}):`);
        for (const c of diff.changedPrompts) console.log(` - ${c.key}: ${c.before} -> ${c.after}`);
      } else {
        console.log("\nNo per-prompt label changes between these runs.");
      }
      return;
    }

    default:
      console.error(`Unknown command: ${command}`);
      printUsage();
      process.exitCode = 1;
  }
}

void main();
