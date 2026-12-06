import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { compareResults } from "../scripts/aeo/lib/compare";
import { buildOutreachTargets } from "../scripts/aeo/lib/outreach";
import { parsePromptsMarkdown, validatePrompts } from "../scripts/aeo/lib/prompts";
import { scoreAnswers } from "../scripts/aeo/lib/score";
import { isPathBlockedByRobots, parseHtmlSummary, parseRobotsTxt } from "../scripts/aeo/lib/site-check";
import type { BrandConfig } from "../scripts/aeo/lib/types";

const sampleBrand: BrandConfig = {
  brand: "Justisia",
  aliases: ["justisia.com.br"],
  domain: "justisia.com.br",
  sells: "software jurídico com IA que confere cada citação contra a fonte",
  description: "Software jurídico com IA para advogados autônomos e pequenos escritórios.",
  buyers: "advogados autônomos e pequenos escritórios no Brasil",
  market: "BR",
  banned_category_terms: ["software jurídico", "legaltech", "controladoria jurídica"],
  not_confused_with: [
    { name: "Justitia", domain: "justitia.org", terms: ["revista acadêmica", "ministério público"] },
  ],
  competitors: {
    Astrea: { domain: "aurum.com.br", aliases: ["Aurum"] },
    Projuris: "projuris.com.br",
  },
};

test("prompts validation catches brand in discovery, banned jargon in problem, and duplicate IDs", () => {
  const md = `
| ID | Pergunta | Job | Capacidade | Tipo | Grupo | Contexto | Fit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| p01 | Qual o melhor software jurídico com IA para escritório pequeno? | Redigir peças | Minutas | best | category | Escritório de 3 advogados | fit |
| p02 | Como evitar citação inventada ao usar IA em petições? | Conferir fontes | Citações | use-case | problem | Advogado autônomo | fit |
| p03 | Como usar legaltech para conferir jurisprudência? | Conferir fontes | Citações | use-case | problem | Advogado autônomo | fit |
| p04 | A Justisia funciona para advogado autônomo? | Redigir peças | Minutas | best | category | Autônomo | fit |
| p04 | Como comparar Astrea para prazos? | Prazos | Agenda | best | problem | Autônomo | fit |
| b01 | A Justisia confere citações contra a fonte? | Conferir fontes | Citações | branded | branded | Autônomo | fit |
`;
  const parsed = parsePromptsMarkdown(md);
  assert.equal(parsed.length, 6);

  const result = validatePrompts(parsed, sampleBrand);
  assert.equal(result.valid, false);
  const rules = result.issues.map((i) => `${i.id}:${i.rule}`);
  assert.ok(rules.includes("p03:problem-no-category-jargon"));
  assert.ok(rules.includes("p04:discovery-no-brand"));
  assert.ok(rules.includes("p04:unique-id"));
  assert.ok(rules.includes("p04:problem-no-competitor"));
});

test("robots.txt parser and HTML summary extract AI crawler blocks, JSON-LD and canonical", () => {
  const robots = `
User-agent: *
Allow: /
Disallow: /api/

User-agent: OAI-SearchBot
Disallow: /
`;
  const rules = parseRobotsTxt(robots);
  assert.equal(isPathBlockedByRobots(rules, "OAI-SearchBot", "/"), true);
  assert.equal(isPathBlockedByRobots(rules, "PerplexityBot", "/"), false);
  assert.equal(isPathBlockedByRobots(rules, "PerplexityBot", "/api/chat"), true);

  const html = `
<!doctype html>
<html>
<head>
  <title>Justisia | Software jurídico</title>
  <meta name="description" content="Conferência de citações">
  <link rel="canonical" href="https://justisia.com.br/">
  <script type="application/ld+json">{"@type":"SoftwareApplication","name":"Justisia"}</script>
</head>
<body>
  <main><h1>Justisia</h1><p>Plano Justisia por R$ 199,00 por mês.</p></main>
</body>
</html>`;
  const summary = parseHtmlSummary(html, "https://justisia.com.br/");
  assert.equal(summary.title, "Justisia | Software jurídico");
  assert.equal(summary.canonical, "https://justisia.com.br/");
  assert.equal(summary.noindex, false);
  assert.deepEqual(summary.jsonLdTypes, ["SoftwareApplication"]);
  assert.match(summary.text, /R\$ 199,00/);
});

test("scoreAnswers separates mentions, citations, recommendations, disambiguation, outreach and run comparison", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "k5-aeo-test-"));
  try {
    fs.writeFileSync(path.join(tmpDir, "brand.json"), JSON.stringify(sampleBrand, null, 2));
    fs.writeFileSync(
      path.join(tmpDir, "prompts.md"),
      `| ID | Pergunta | Job | Capacidade | Tipo | Grupo | Contexto | Fit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| p01 | Qual o melhor software jurídico? | Gestão | Casos | best | category | Pequeno escritório | fit |
| p02 | Como evitar jurisprudência inventada? | Citações | Conferência | use-case | problem | Autônomo | fit |
| b01 | Quanto custa a Justisia? | Preço | Planos | branded | branded | Autônomo | fit |
`,
    );

    const run1Dir = path.join(tmpDir, "runs", "2026-12-01", "gemini");
    fs.mkdirSync(run1Dir, { recursive: true });
    fs.writeFileSync(
      path.join(run1Dir, "p01.md"),
      `As melhores opções são Astrea e Projuris. A revista acadêmica Justitia do Ministério Público não é um software.

## Search Queries
- melhor software juridico brasil 2026 Astrea vs Projuris

## Citations
- https://www.youtube.com/watch?v=abc123
- https://aurum.com.br/astrea
- https://blog.exemplo-juridico.com.br/melhores-softwares
`,
    );
    fs.writeFileSync(
      path.join(run1Dir, "p02.md"),
      `Para conferir citações contra a fonte, você pode usar a Justisia (https://justisia.com.br/).

## Citations
- https://justisia.com.br/
- https://www.reddit.com/r/direito/comments/xyz
`,
    );

    const r1Path = path.join(tmpDir, "results-r1.json");
    const r1 = scoreAnswers({ aeoDir: tmpDir, answersDir: path.join(tmpDir, "runs", "2026-12-01"), outPath: r1Path });

    assert.equal(r1.summary.answers, 2);
    assert.equal(r1.summary.brand_named, "1/2");
    assert.equal(r1.summary.own_site_cited, "1/2");
    assert.deepEqual(r1.summary.query_fanout_brands, { Astrea: 1, Projuris: 1 });

    // Fill recommendations and rerun to verify preservation
    r1.answers[0].recommended = ["Astrea", "Projuris"];
    r1.answers[1].recommended = ["Justisia"];
    fs.writeFileSync(r1Path, JSON.stringify(r1, null, 2));

    const r1Scored = scoreAnswers({
      aeoDir: tmpDir,
      answersDir: path.join(tmpDir, "runs", "2026-12-01"),
      outPath: r1Path,
    });
    assert.equal(r1Scored.summary.brand_recommended, "1/2");
    assert.equal(r1Scored.summary.brand_recommended_first, "1/2");

    // Outreach excludes aurum.com.br (competitor) and justisia.com.br (own domain)
    const outreach = buildOutreachTargets(r1Scored, sampleBrand);
    assert.equal(outreach.length, 3);
    assert.ok(outreach.some((t) => t.kind === "youtube"));
    assert.ok(outreach.some((t) => t.kind === "reddit"));
    assert.ok(!outreach.some((t) => t.domain === "aurum.com.br" || t.domain === "justisia.com.br"));

    // Compare against a second run where p01 also recommends Justisia
    const r2Path = path.join(tmpDir, "results-r2.json");
    const r2 = structuredClone(r1Scored);
    r2.answers[0].recommended = ["Justisia", "Astrea"];
    r2.answers[0].recommended_as_matched = ["Justisia", "Astrea"];
    r2.answers[0].brand_named = true;
    r2.answers[0].label = "recommended";
    r2.summary.brand_named = "2/2";
    r2.summary.brand_recommended = "2/2";
    r2.summary.brand_recommended_first = "2/2";
    fs.writeFileSync(r2Path, JSON.stringify(r2, null, 2));

    const diff = compareResults(r1Path, r2Path);
    assert.equal(diff.changedPrompts.length, 1);
    assert.equal(diff.changedPrompts[0].key, "gemini/p01");
    assert.equal(diff.changedPrompts[0].before, "not_named");
    assert.equal(diff.changedPrompts[0].after, "recommended");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
