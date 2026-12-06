import fs from "node:fs";
import path from "node:path";
import { extractDomain, isOwnedBy } from "./score";
import type { BrandConfig, OutreachSourceKind, OutreachTarget, ScoreResults } from "./types";

const HIGH_INTENT_TYPES = new Set(["best", "alternatives", "vs", "price", "budget", "melhor", "alternativas"]);

function classifySource(domain: string, url: string): OutreachSourceKind {
  const d = domain.toLowerCase();
  if (d === "youtube.com" || d === "youtu.be" || d.endsWith(".youtube.com")) return "youtube";
  if (d === "reddit.com" || d.endsWith(".reddit.com")) return "reddit";
  if (
    /g2\.com|capterra|getapp|softwareadvice|b2bstack|kmaleon|trustpilot|reclameaqui|producthunt/i.test(d)
  ) {
    return "directory";
  }
  if (/gov\.br|oab\.org\.br|cnj\.jus\.br|stj\.jus\.br|stf\.jus\.br|planalto\.gov\.br/i.test(d)) {
    return "official";
  }
  if (/quora|linkedin\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|tabnews|medium\.com/i.test(d)) {
    return "community";
  }
  if (/\/(blog|artigo|melhores|comparativo|ranking|review|alternativas)/i.test(url)) {
    return "editorial";
  }
  return "editorial";
}

export function buildOutreachTargets(results: ScoreResults, brand: BrandConfig): OutreachTarget[] {
  const trackedHosts: string[] = [extractDomain(brand.domain)];
  for (const entry of Object.values(brand.competitors ?? {})) {
    const d = extractDomain(typeof entry === "string" ? entry : entry.domain);
    if (d) trackedHosts.push(d);
  }

  const byUrl = new Map<
    string,
    {
      url: string;
      domain: string;
      kind: OutreachSourceKind;
      citedCount: number;
      highIntentCitedCount: number;
      questionIds: Set<string>;
      engines: Set<string>;
      competitors: Set<string>;
      brandMentioned: boolean;
    }
  >();

  for (const row of results.answers) {
    if (row.isBranded) continue;
    const isHighIntent = HIGH_INTENT_TYPES.has((row.type || "").toLowerCase());
    const competitorsInRow = row.named_in_order.filter((n) => n !== brand.brand);

    const targetsInRow =
      row.cited_urls.length > 0
        ? row.cited_urls
        : row.cited_domains.map((d) => `https://${d}`);

    for (const rawUrl of targetsInRow) {
      const domain = extractDomain(rawUrl);
      if (!domain) continue;
      if (trackedHosts.some((h) => isOwnedBy(domain, h))) continue;

      const existing = byUrl.get(rawUrl) ?? {
        url: rawUrl,
        domain,
        kind: classifySource(domain, rawUrl),
        citedCount: 0,
        highIntentCitedCount: 0,
        questionIds: new Set<string>(),
        engines: new Set<string>(),
        competitors: new Set<string>(),
        brandMentioned: false,
      };

      existing.citedCount += 1;
      if (isHighIntent) existing.highIntentCitedCount += 1;
      existing.questionIds.add(row.id);
      existing.engines.add(row.engine);
      for (const comp of competitorsInRow) existing.competitors.add(comp);
      if (row.brand_named) existing.brandMentioned = true;
      byUrl.set(rawUrl, existing);
    }
  }

  return [...byUrl.values()]
    .map((item) => ({
      url: item.url,
      domain: item.domain,
      kind: item.kind,
      citedCount: item.citedCount,
      highIntentCitedCount: item.highIntentCitedCount,
      questionIds: [...item.questionIds].sort(),
      engines: [...item.engines].sort(),
      competitorsInAnswers: [...item.competitors].sort(),
      brandMentionedInAnswers: item.brandMentioned,
    }))
    .sort((a, b) => {
      if (b.highIntentCitedCount !== a.highIntentCitedCount) {
        return b.highIntentCitedCount - a.highIntentCitedCount;
      }
      if (b.citedCount !== a.citedCount) return b.citedCount - a.citedCount;
      return Number(a.brandMentionedInAnswers) - Number(b.brandMentionedInAnswers);
    });
}

export function writeOutreachFiles(
  aeoDir: string,
  results: ScoreResults,
  brand: BrandConfig,
): { targets: OutreachTarget[]; mdPath: string; jsonPath: string } {
  const targets = buildOutreachTargets(results, brand);
  const jsonPath = path.join(aeoDir, "outreach.json");
  const mdPath = path.join(aeoDir, "outreach.md");

  fs.writeFileSync(jsonPath, `${JSON.stringify(targets, null, 2)}\n`, "utf-8");

  const lines: string[] = [
    `# Outreach List (AI-Cited Third-Party Sources) — ${brand.brand}`,
    "",
    `Generated: ${new Date().toISOString()}`,
    `Excluded own domain (${brand.domain}) and competitor domains. Ranked by high-intent citations first.`,
    "",
  ];

  if (targets.length === 0) {
    lines.push("No third-party cited URLs found in discovery answers yet.");
  } else {
    const byKind = new Map<OutreachSourceKind, number>();
    for (const t of targets) byKind.set(t.kind, (byKind.get(t.kind) ?? 0) + 1);
    lines.push("## Source Breakdown");
    for (const [kind, count] of [...byKind.entries()].sort((a, b) => b[1] - a[1])) {
      lines.push(`- **${kind}**: ${count} URLs`);
    }
    lines.push("");
    lines.push("## Ranked Targets");
    lines.push("| Citations (High-Intent) | Kind | Brand Named? | Competitors in Answers | Question IDs | URL |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const t of targets) {
      lines.push(
        `| ${t.citedCount} (${t.highIntentCitedCount}) | ${t.kind} | ${t.brandMentionedInAnswers ? "yes" : "no"} | ${t.competitorsInAnswers.join(", ") || "-"} | ${t.questionIds.join(", ")} | ${t.url} |`,
      );
    }
  }

  fs.writeFileSync(mdPath, `${lines.join("\n")}\n`, "utf-8");
  return { targets, mdPath, jsonPath };
}
