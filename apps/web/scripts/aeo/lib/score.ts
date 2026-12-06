import fs from "node:fs";
import path from "node:path";
import { loadPromptsFile } from "./prompts";
import type {
  AnswerRow,
  BrandConfig,
  BucketSummary,
  ConfusableEntity,
  PromptRow,
  ScoreResults,
  ScoreSummary,
} from "./types";

const URL_RE = /https?:\/\/[^\s)\]>\"'<]+/gi;
const LABEL_RE = /[(\[]\s*((?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?:\/[^\s)\]]*)?\s*[)\]]/gi;
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+|\r?\n/;
const ANSWER_FILE_RE = /^([pb]\d+)(?:-r(\d+))?\.md$/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildNamePattern(name: string): RegExp {
  return new RegExp(`(?<![\\w.-])${escapeRegExp(name)}(?![\\w-])`, "gi");
}

export function extractDomain(rawUrl: string): string {
  const value = rawUrl.trim();
  if (!value) return "";
  try {
    const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value.replace(/^\/+/, "")}`;
    const host = new URL(withProto).hostname.toLowerCase();
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch {
    return "";
  }
}

export function isOwnedBy(domain: string, ownerHost: string): boolean {
  if (!domain || !ownerHost) return false;
  return domain === ownerHost || domain.endsWith(`.${ownerHost}`);
}

function getConfusableTerms(entries?: Array<string | ConfusableEntity>): string[] {
  const terms: string[] = [];
  for (const entry of entries ?? []) {
    if (typeof entry === "string") {
      terms.push(entry);
    } else if (entry && typeof entry === "object") {
      if (entry.name) terms.push(entry.name);
      if (entry.domain) terms.push(entry.domain);
      if (entry.terms) terms.push(...entry.terms);
    }
  }
  return terms.map((t) => t.trim().toLowerCase()).filter(Boolean);
}

function sentenceAt(text: string, pos: number): string {
  let start = 0;
  for (const match of text.matchAll(new RegExp(SENTENCE_SPLIT_RE.source, "g"))) {
    const idx = match.index ?? 0;
    const end = idx + match[0].length;
    if (end <= pos) {
      start = end;
    } else if (idx >= pos) {
      return text.slice(start, idx);
    }
  }
  return text.slice(start);
}

function extractSearchQueries(markdown: string): string[] {
  const queries: string[] = [];
  const sectionMatch = markdown.match(
    /^##\s*(?:Search\s*Queries|Consultas\s*de\s*Busca|Query\s*Fan-?out)\s*$([\s\S]*?)(?=^##\s|\Z)/im,
  );
  if (sectionMatch) {
    for (const line of sectionMatch[1].split(/\r?\n/)) {
      const cleaned = line.replace(/^\s*[-*]\s*/, "").replace(/^["'`]|["'`]$/g, "").trim();
      if (cleaned) queries.push(cleaned);
    }
  }
  // Also support frontmatter `queries: [...]` or `query: "..."`
  const fmMatch = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    for (const line of fmMatch[1].split(/\r?\n/)) {
      const m = line.match(/^\s*-\s*["']?(.+?)["']?\s*$/);
      if (m && fmMatch[1].toLowerCase().includes("queries:")) {
        const q = m[1].trim();
        if (q && !queries.includes(q)) queries.push(q);
      }
    }
  }
  return Array.from(new Set(queries));
}

function cleanUrl(raw: string): string {
  return raw.replace(/[.,;:!?]+$/, "");
}

export interface ScoreOptions {
  aeoDir: string;
  answersDir?: string;
  outPath?: string;
}

export function scoreAnswers(options: ScoreOptions): ScoreResults {
  const brandPath = path.join(options.aeoDir, "brand.json");
  if (!fs.existsSync(brandPath)) {
    throw new Error(`Missing ${brandPath}. Run setup or create aeo/brand.json first.`);
  }
  const brand = JSON.parse(fs.readFileSync(brandPath, "utf-8")) as BrandConfig;
  const promptsList = loadPromptsFile(path.join(options.aeoDir, "prompts.md"));
  const promptsById = new Map<string, PromptRow>(promptsList.map((p) => [p.id, p]));

  const answersDir = options.answersDir ?? path.join(options.aeoDir, "answers");
  const outPath =
    options.outPath ??
    (options.answersDir
      ? path.join(options.aeoDir, `results-${path.basename(path.normalize(answersDir))}.json`)
      : path.join(options.aeoDir, "results.json"));

  // Preserve previously hand/agent-filled `recommended`, `loss_classification`, and `notes`
  const kept = new Map<string, AnswerRow>();
  if (fs.existsSync(outPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(outPath, "utf-8")) as ScoreResults;
      for (const r of prev.answers ?? []) {
        kept.set(`${r.engine}::${r.id}::${r.run ?? 1}`, r);
      }
    } catch {
      throw new Error(`${outPath} exists but is not valid JSON. Fix or move it before rerunning.`);
    }
  }

  const me = brand.brand;
  const tracked: Record<string, { domain: string; aliases: string[] }> = {
    [me]: { domain: extractDomain(brand.domain), aliases: brand.aliases ?? [] },
  };
  for (const [name, entry] of Object.entries(brand.competitors ?? {})) {
    if (typeof entry === "string") {
      tracked[name] = { domain: extractDomain(entry), aliases: [] };
    } else {
      tracked[name] = { domain: extractDomain(entry.domain), aliases: entry.aliases ?? [] };
    }
  }

  const patterns: Record<string, RegExp[]> = {};
  const canonical = new Map<string, string>();
  for (const [name, info] of Object.entries(tracked)) {
    patterns[name] = [buildNamePattern(name), ...info.aliases.map(buildNamePattern)];
    for (const key of [name, ...info.aliases, ...(info.domain ? [info.domain] : [])]) {
      const k = key.trim().toLowerCase();
      if (k && !canonical.has(k)) canonical.set(k, name);
    }
  }

  const ownDomain = tracked[me].domain;
  const notMeTerms = getConfusableTerms(brand.not_confused_with);

  const rows: AnswerRow[] = [];
  const skipped: string[] = [];

  if (fs.existsSync(answersDir)) {
    const engines = fs
      .readdirSync(answersDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    for (const engine of engines) {
      const engineDir = path.join(answersDir, engine);
      const files = fs
        .readdirSync(engineDir, { withFileTypes: true })
        .filter((f) => f.isFile() && f.name.endsWith(".md"))
        .map((f) => f.name)
        .sort();

      for (const fileName of files) {
        const match = fileName.match(ANSWER_FILE_RE);
        if (!match) {
          skipped.push(`${engine}/${fileName}`);
          continue;
        }
        const id = match[1].toLowerCase();
        const run = match[2] ? Number.parseInt(match[2], 10) : 1;
        const fullPath = path.join(engineDir, fileName);
        const text = fs.readFileSync(fullPath, "utf-8");

        const promptMeta = promptsById.get(id);
        const isBranded = id.startsWith("b") || Boolean(promptMeta?.isBranded);

        // Extract cited URLs & inline citation domains
        const citedUrls: string[] = [];
        const citedDomains: string[] = [];
        for (const m of text.matchAll(URL_RE)) {
          const u = cleanUrl(m[0]);
          if (!citedUrls.includes(u)) citedUrls.push(u);
          const d = extractDomain(u);
          if (d && !citedDomains.includes(d)) citedDomains.push(d);
        }
        for (const m of text.matchAll(LABEL_RE)) {
          const d = extractDomain(m[1]);
          if (d && !citedDomains.includes(d)) citedDomains.push(d);
        }

        const searchQueries = extractSearchQueries(text);

        // Strip URLs and inline domain labels when scanning brand mentions in prose
        const prose = text.replace(URL_RE, " ").replace(LABEL_RE, " ");
        const firstPos = new Map<string, number>();
        const skippedMentions: string[] = [];

        for (const [brandName, regs] of Object.entries(patterns)) {
          for (const reg of regs) {
            reg.lastIndex = 0;
            for (const m of prose.matchAll(reg)) {
              const pos = m.index ?? 0;
              if (brandName === me && notMeTerms.length > 0) {
                const sent = sentenceAt(prose, pos).toLowerCase();
                if (notMeTerms.some((term) => sent.includes(term))) {
                  skippedMentions.push(sentenceAt(prose, pos).trim().slice(0, 140));
                  continue;
                }
              }
              const existing = firstPos.get(brandName);
              if (existing === undefined || pos < existing) {
                firstPos.set(brandName, pos);
              }
            }
          }
        }

        const namedInOrder = [...firstPos.entries()]
          .sort((a, b) => a[1] - b[1])
          .map(([name]) => name);

        const brandNamed = namedInOrder.includes(me);
        const brandPosition = brandNamed ? namedInOrder.indexOf(me) + 1 : null;
        const ownSiteCited = citedDomains.some((d) => isOwnedBy(d, ownDomain));

        const prev = kept.get(`${engine}::${id}::${run}`);
        rows.push({
          engine,
          id,
          run,
          file: path.relative(options.aeoDir, fullPath).replace(/\\/g, "/"),
          prompt: promptMeta?.question ?? "",
          job: promptMeta?.job ?? "",
          capability: promptMeta?.capability ?? "",
          type: promptMeta?.type ?? "",
          group: promptMeta?.group ?? (isBranded ? "branded" : ""),
          isBranded,
          brand_named: brandNamed,
          brand_position_among_named: brandPosition,
          own_site_cited: ownSiteCited,
          named_in_order: namedInOrder,
          names_no_tracked_brand: namedInOrder.length === 0,
          cited_urls: citedUrls,
          cited_domains: citedDomains,
          search_queries: searchQueries,
          mentions_skipped_as_other_product: skippedMentions,
          recommended: prev?.recommended ?? null,
          loss_classification: prev?.loss_classification ?? null,
          notes: prev?.notes,
          label: null,
        });
      }
    }
  }

  const discovery = rows.filter((r) => !r.isBranded);
  const branded = rows.filter((r) => r.isBranded);

  const timesNamedPerBrand: Record<string, number> = {};
  for (const name of Object.keys(tracked)) {
    timesNamedPerBrand[name] = discovery.filter((r) => r.named_in_order.includes(name)).length;
  }

  function buildBuckets(selector: (r: AnswerRow) => string): Record<string, BucketSummary> {
    const groups = new Map<string, AnswerRow[]>();
    for (const r of discovery) {
      const key = selector(r) || "untagged";
      const list = groups.get(key) ?? [];
      list.push(r);
      groups.set(key, list);
    }
    const result: Record<string, BucketSummary> = {};
    for (const [k, grp] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      result[k] = {
        answers: grp.length,
        brand_named: `${grp.filter((r) => r.brand_named).length}/${grp.length}`,
        own_site_cited: `${grp.filter((r) => r.own_site_cited).length}/${grp.length}`,
      };
    }
    return result;
  }

  const thirdPartyDomainCounts = new Map<string, number>();
  const thirdPartyUrlCounts = new Map<string, number>();
  const trackedHosts = Object.values(tracked).map((v) => v.domain).filter(Boolean);

  for (const r of discovery) {
    for (const d of r.cited_domains) {
      if (!trackedHosts.some((h) => isOwnedBy(d, h))) {
        thirdPartyDomainCounts.set(d, (thirdPartyDomainCounts.get(d) ?? 0) + 1);
      }
    }
    for (const u of r.cited_urls) {
      const d = extractDomain(u);
      if (d && !trackedHosts.some((h) => isOwnedBy(d, h))) {
        thirdPartyUrlCounts.set(u, (thirdPartyUrlCounts.get(u) ?? 0) + 1);
      }
    }
  }

  // Query fan-out brand appearances
  const queryFanoutBrands: Record<string, number> = {};
  for (const r of discovery) {
    if (r.search_queries.length === 0) continue;
    const joined = r.search_queries.join("\n");
    for (const [name, regs] of Object.entries(patterns)) {
      if (regs.some((reg) => { reg.lastIndex = 0; return reg.test(joined); })) {
        queryFanoutBrands[name] = (queryFanoutBrands[name] ?? 0) + 1;
      }
    }
  }

  // Match hand/agent-filled `recommended` lists
  const unmatched = new Map<string, number>();
  for (const r of rows) {
    if (Array.isArray(r.recommended)) {
      const matched: string[] = [];
      for (const rawName of r.recommended) {
        const mapped = canonical.get(rawName.trim().toLowerCase());
        const resolved = mapped ?? rawName.trim();
        if (!mapped && resolved) {
          unmatched.set(resolved, (unmatched.get(resolved) ?? 0) + 1);
        }
        if (resolved && !matched.includes(resolved)) matched.push(resolved);
      }
      r.recommended_as_matched = matched;
      r.label = matched.includes(me) ? "recommended" : r.brand_named ? "mentioned" : "not_named";
    } else {
      r.label = null;
    }
  }

  const filled = discovery.filter((r) => Array.isArray(r.recommended));
  const summary: ScoreSummary = {
    generated_at: new Date().toISOString(),
    answers_dir: path.relative(options.aeoDir, answersDir).replace(/\\/g, "/") || "answers",
    answers: discovery.length,
    branded_answers: branded.length,
    brand_named: `${discovery.filter((r) => r.brand_named).length}/${discovery.length}`,
    own_site_cited: `${discovery.filter((r) => r.own_site_cited).length}/${discovery.length}`,
    named_first: `${discovery.filter((r) => r.brand_position_among_named === 1).length}/${discovery.length}`,
    times_named_per_brand: timesNamedPerBrand,
    by_engine: buildBuckets((r) => r.engine),
    by_type: buildBuckets((r) => r.type),
    by_group: buildBuckets((r) => r.group),
    by_capability: buildBuckets((r) => r.capability),
    top_cited_third_party_domains: [...thirdPartyDomainCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15),
    top_cited_third_party_urls: [...thirdPartyUrlCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20),
    answers_naming_no_tracked_brand: discovery
      .filter((r) => r.names_no_tracked_brand)
      .map((r) => `${r.engine}/${r.id}${r.run > 1 ? `-r${r.run}` : ""}`),
    recommended_lists_filled: `${filled.length}/${discovery.length}`,
    recommended_names_matching_no_tracked_brand: Object.fromEntries(
      [...unmatched.entries()].sort((a, b) => b[1] - a[1]),
    ),
    query_fanout_brands: Object.keys(queryFanoutBrands).length > 0 ? queryFanoutBrands : undefined,
    skipped_files: skipped,
  };

  if (filled.length > 0) {
    const recCounts = new Map<string, number>();
    let totalRecs = 0;
    for (const r of filled) {
      for (const b of r.recommended_as_matched ?? []) {
        recCounts.set(b, (recCounts.get(b) ?? 0) + 1);
        totalRecs += 1;
      }
    }
    const mine = filled.filter((r) => (r.recommended_as_matched ?? []).includes(me));
    summary.brand_recommended = `${mine.length}/${filled.length}`;
    summary.brand_mentioned_not_recommended = `${filled.filter((r) => r.label === "mentioned").length}/${filled.length}`;
    summary.brand_recommended_first = `${filled.filter((r) => r.recommended_as_matched?.[0] === me).length}/${filled.length}`;
    summary.brand_positions_when_recommended = mine.map((r) => {
      const list = r.recommended_as_matched ?? [];
      return `${list.indexOf(me) + 1} of ${list.length}`;
    });
    summary.share_of_voice =
      totalRecs > 0
        ? Object.fromEntries(
            [...recCounts.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(([b, c]) => [b, `${((100 * c) / totalRecs).toFixed(1)}%`]),
          )
        : {};
    summary.recommended_no_vendor = filled
      .filter((r) => (r.recommended_as_matched ?? []).length === 0)
      .map((r) => `${r.engine}/${r.id}${r.run > 1 ? `-r${r.run}` : ""}`);

    const addRecsToBucket = (
      buckets: Record<string, BucketSummary>,
      selector: (r: AnswerRow) => string,
    ) => {
      for (const [k, bucket] of Object.entries(buckets)) {
        const grp = filled.filter((r) => (selector(r) || "untagged") === k);
        if (grp.length > 0) {
          bucket.recommended = `${grp.filter((r) => (r.recommended_as_matched ?? []).includes(me)).length}/${grp.length}`;
        }
      }
    };
    addRecsToBucket(summary.by_engine, (r) => r.engine);
    addRecsToBucket(summary.by_type, (r) => r.type);
    addRecsToBucket(summary.by_group, (r) => r.group);
    addRecsToBucket(summary.by_capability, (r) => r.capability);
  }

  const output: ScoreResults = { brand: me, summary, answers: rows };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf-8");

  return output;
}
