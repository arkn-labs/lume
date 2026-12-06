# AEO Baseline Report — Justisia (`aeo/report.md`)

## 1. The Verdict

On 2026-12-06, Google AI Search recommended **Projuris** in 10 of 25 buyer answers, **Jurídico AI** in 9, **Astrea** in 6, and **Justisia in 0 of 25** (0% mentioned, 0% cited, 0% recommended). On branded queries (`b01`–`b05`), AI does not yet recognize Justisia (`justisia.com.br`) as a software product — asking "O que é a Justisia?" returns the medicinal plant *Justicia pectoralis* (Chambá) or a typo for "Justiça", and pricing queries return competitors (`Jus IA`, `Justemis`, `Jusfy`).

## 2. Assumptions

- **Brand:** Justisia (`justisia.com.br`), rebranded 2026-12-02.
- **Product:** Software jurídico com IA que confere cada citação contra a fonte, para advogados autônomos e pequenos escritórios (`R$ 199,00/mês por escritório`, 14 dias grátis sem cartão).
- **Market / Language:** Brazil (`BR`, `pt-BR`).
- **Engine & Sample:** `google-ai` (live web-grounded search), 1 run per prompt across 25 frozen discovery prompts (`p01`–`p25`) + 5 branded prompts (`b01`–`b05`), collected 2026-12-06.

## 3. Scoreboard (Discovery Prompts `p01`–`p25`)

| Metric | Result |
| --- | --- |
| Brand recommended | **0 / 25** (0.0%) |
| Brand mentioned (named) | **0 / 25** (0.0%) |
| Own site (`justisia.com.br`) cited | **0 / 25** (0.0%) |
| Recommended first | **0 / 25** (0.0%) |
| Category prompts (`p01`, `p04`, `p06`, `p07`, `p09`, `p12`, `p14`, `p16`, `p20`, `p21`, `p24`) | 0 / 11 named, 0 / 11 cited, 0 / 11 recommended |
| Problem prompts (`p02`, `p03`, `p05`, `p08`, `p10`, `p11`, `p13`, `p15`, `p17`, `p18`, `p19`, `p22`, `p23`, `p25`) | 0 / 14 named, 0 / 14 cited, 0 / 14 recommended |

## 4. Why Justisia Lost

| Loss Classification | Count (Discovery) | Example Prompt |
| --- | --- | --- |
| `missing_information` | 18 | `p09` ("teste grátis sem cartão e sem fidelidade" — 100% vendor-cited; Justisia has no `/planos` URL) |
| `missing_third_party_coverage` | 6 | `p01` ("melhor IA jurídica sem inventar jurisprudência" — dominated by Migalhas, Nação Digital, Jurídico AI) |
| `not_a_fit` (generic advice, 0 vendors recommended) | 1 | `p25` (generic human-in-the-loop workflow advice) |

## 5. Who AI Recommends Instead (Top Competitors)

| Competitor | Named in Discovery Answers | Share of Voice (Recommended) |
| --- | --- | --- |
| Projuris | 10 / 25 | 8.2% |
| Jurídico AI | 9 / 25 | 7.3% |
| Astrea (Aurum) | 6 / 25 | 3.6% |
| AdvPlan | 5 / 25 | 4.5% |
| Cálculo Jurídico | 4 / 25 | 3.6% |
| Easyjur | 4 / 25 | 3.6% |
| Jusbrasil (Jus IA) | 4 / 25 | 3.6% |
| LinkLei | 4 / 25 | 3.6% |
| Advbox | 4 / 25 | 3.6% |
| Locus.IA | 4 / 25 | 2.7% |
| Turivius / MinutaIA / JusDocs / ChatADV / Legalcloud / NotebookLM | 3 / 25 each | 2.7% each |

Notable newly discovered specialists in Justisia's exact niche: **Verifica (Amicus.IA)** and **OpenDetector (OAB/Forlex)** in `p02` (citation verification), and **AdvPlan** (winning 5 prompts via dedicated feature/pricing URLs).

## 6. Up for Grabs

- `p25` (working with an AI text assistant without losing control): **0 vendors recommended**.
- `p10` (4-lawyer team avoiding expensive per-seat software): AI recommended **Notion** and **Trello** instead of any Brazilian legal software — wide open for Justisia's fixed per-office pricing.

## 7. Branded Accuracy & Entity Collisions (`b01`–`b05`)

Full audit in `aeo/accuracy.md`:
- **0 / 5** branded prompts recognized `justisia.com.br`.
- `b01` collided with the medicinal plant ***Justicia pectoralis*** (Chambá).
- `b03` confused Justisia with **Jus IA**, **Justemis**, **Jusfy**, **Processei.ia**, and **Justia (US)**.
- `b04` cited the lookalike domain **`juristia.com.br`**.

## 8. Site Technical Check (`aeo/site-check.json`)

- **Working well:** HTTP 200 SSR HTML (10,535 chars), 4 JSON-LD schemas, raw BRL prices (`R$ 199,00`, `R$ 49,00`), `/llms.txt` present, zero AI crawlers blocked in `robots.txt` or CDN.
- **Problems to fix:**
  1. `sitemap.xml` has only 3 URLs and **0 `<lastmod>` dates**.
  2. `/sobre` and `/verify` are linked on `/` but missing from `sitemap.xml`.
  3. `/client` and `/verify` are missing `<link rel="canonical">`.

## 9. Top Priority Fixes (Full Details in `aeo/actions.md`)

1. **Fix `sitemap.ts` + canonicals + `Organization.sameAs`** (`apps/web/src/app/sitemap.ts`, `page.tsx`, `verify/page.tsx`, `client/layout.tsx`) and submit sitemap to **Google Search Console** and **Bing Webmaster Tools**.
2. **Ship dedicated `/planos` page** (`R$ 199,00/mês por escritório`, `14 dias grátis sem cartão`, `PIX/cartão`, `sem fidelidade`) to capture `b03`, `p09`, `p07`, `p10`.
3. **Ship `/conferencia-de-citacoes` and `/justisia-vs-chatgpt` pages** with real screenshots and SSR copy to capture `b02`, `b04`, `p01`, `p02`, `p04`, `p19`.
4. **Claim directory profiles** on `capterra.com.br` and `b2bstack.com.br` (cited in `p07`, `p20`).
5. **Execute citation-based outreach & YouTube videos** targeting the top external domains in `aeo/outreach.md`: `migalhas.com.br` (5), `youtube.com` (4), `inspire-se.co` (3), `juridiq.com.br` (3), `nacao.digital` (2), `juridigital.com.br` (2), `advoup.com.br` (2), `alura.com.br` (2).

## 10. Limits & Next Measurement

- Single engine (`google-ai`) and 1 run per prompt on 2026-12-06. ChatGPT, Perplexity, Claude, and Copilot were not yet measured; use `aeo/runs/2026-12-06/manual.md` (or set API keys and run `pnpm aeo collect`) to add multi-engine baselines.
- Re-run the exact same frozen `aeo/prompts.md` IDs 2–4 weeks after shipping the top fixes and compare with `pnpm aeo compare aeo/results-2026-12-06.json aeo/results-<new-date>.json`.
