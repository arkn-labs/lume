# Top 10 Lost Buying Questions — Diagnosis (`aeo/losses.md`)

**Baseline run:** `2026-12-06` (`google-ai`, 25 discovery prompts, 5 branded prompts).
**Result:** Justisia was named in **0/25** discovery answers, cited in **0/25**, and recommended in **0/25**.

Ranked by commercial buyer intent first, then competitor win density. Every finding traces directly to `aeo/runs/2026-12-06/google-ai/<id>.md` and `apps/web/src/app/`.

---

## 1. `p01` (category | best) — Conferência de citações
- **Question:** "Qual a melhor IA jurídica brasileira para redigir petições sem inventar jurisprudência?"
- **Recommendation excerpt:** Recommends Jurídico AI, Jus IA (Jusbrasil) / JusDocs, MinutaIA, and Turivius (GPTuri). Justisia: **left out**.
- **Cited domains:** `juridico.ai` (competitor), `minutaia.com.br` (competitor), `ialocus.com.br` (competitor), `sijur.com.br` (competitor), `migalhas.com.br` (publisher), `nacao.digital` (publisher), `inspire-se.co` (publisher), `juridigital.com.br` (publisher).
- **Existing page on `justisia.com.br`:** Homepage `/` mentions citation checking briefly in hero and FAQ; **no dedicated page** explaining how Justisia's citation verification works (statuses: confere, sustenta em parte, não tem fonte, contradiz).
- **Classification:** `missing_third_party_coverage` (compounded by no dedicated feature page).
- **Proposed fix:** Create `/conferencia-de-citacoes` (or expand `/` + `/sobre` and link in `sitemap.ts` + `llms.txt`) with real product screenshots and exact verification states, then pitch inclusion to `migalhas.com.br`, `nacao.digital`, `inspire-se.co`, and `juridigital.com.br`.

## 2. `p02` (problem | feature) — Auditoria de leis e julgados antes do protocolo
- **Question:** "Qual ferramenta confere automaticamente se as leis e julgados de uma petição existem de verdade antes do protocolo?"
- **Recommendation excerpt:** Recommends Verifica (Amicus.IA), OpenDetector (OAB/Forlex), SIJUR, LawX, Jurídico AI, Locus.IA. Justisia: **left out**.
- **Cited domains:** `amicusia.com.br` (competitor), `oab.org.br` (official), `sijur.com.br` (competitor), `ialocus.com.br` (competitor), `juridico.ai` (competitor), `advoup.com.br` (publisher).
- **Existing page on `justisia.com.br`:** None dedicated (only a brief FAQ item on `/`).
- **Classification:** `missing_information`.
- **Proposed fix:** Publish a dedicated workflow page showing step-by-step how Justisia verifies citations before filing (`/conferencia-de-citacoes`), targeting exact buyer language ("conferir se as leis e julgados existem antes do protocolo").

## 3. `p06` (category | best) — Melhor software jurídico com IA para advogado autônomo
- **Question:** "Qual o melhor software jurídico com IA para advogado autônomo no Brasil em 2026?"
- **Recommendation excerpt:** Recommends Astrea for organization/deadlines and Jurídico AI or Jus IA for drafting/research; also mentions ADVBOX, Projuris, ChatADV, Turivius, Locus.IA. Justisia: **left out**.
- **Cited domains:** `projuris.com.br`, `aurum.com.br`, `juridico.ai`, `sijur.com.br`, `ialocus.com.br`, `advplan.com.br` (competitors); `rulex.org`, `doc9.com.br`, `juspronto.com.br`, `alura.com.br` (publishers).
- **Existing page on `justisia.com.br`:** `/` targets "advogados autônomos e pequenos escritórios", but has zero third-party citations and no standalone `/para-advogados-autonomos` or `/comparativo` page.
- **Classification:** `missing_third_party_coverage`.
- **Proposed fix:** Pitch Justisia to `alura.com.br`, `doc9.com.br`, `juspronto.com.br`, and `rulex.org` roundups, plus claim directory listings (Capterra BR, B2B Stack) so Justisia enters comparison lists.

## 4. `p09` (category | budget) — Teste grátis sem cartão e mensal sem fidelidade
- **Question:** "Qual software jurídico oferece teste grátis sem cartão de crédito e pagamento mensal sem fidelidade?"
- **Recommendation excerpt:** Recommends Projuris ADV (7 dias), EasyJur (7 dias), LinkLei, AdvPlan (14 dias sem cartão), Dashboard.adv.br. Justisia: **left out** (despite offering literally 14 dias grátis sem cartão e pagamento mensal no PIX ou cartão sem fidelidade!).
- **Cited domains:** `advplan.com.br`, `projuris.com.br`, `linklei.com.br`, `easyjur.com`, `dashboard.adv.br` (all 5 are competitor pricing/plan pages!).
- **Existing page on `justisia.com.br`:** Pricing is only an anchor section (`/#planos`) on `/`; there is **no dedicated `/planos` URL** indexed in `sitemap.xml`!
- **Classification:** `missing_information`.
- **Proposed fix:** Create a dedicated `/planos` page (or ensure `/planos` renders the full transparent pricing, R$ 199,00/mês por escritório, 14 dias grátis sem cartão, PIX/cartão, sem fidelidade, and add it to `sitemap.ts` + `llms.txt`). Notice 100% of citations in `p09` were vendor pages!

## 5. `p20` (category | alternatives) — Alternativas ao Astrea e Projuris com IA integrada
- **Question:** "Quais são as melhores alternativas ao Astrea e ao Projuris que já vêm com IA integrada para redigir peças?"
- **Recommendation excerpt:** Recommends ADVBox, EasyJur, Preâmbulo Tech, Jus IA, Jurídico AI, ChatADV, vLex. Justisia: **left out**.
- **Cited domains:** `aurum.com.br`, `projuris.com.br`, `preambulo.com.br`, `sijur.com.br` (competitors); `capterra.com.br`, `b2bstack.com.br` (directories); `asquadz.ai`, `nacao.digital`, `juridigital.com.br` (publishers).
- **Existing page on `justisia.com.br`:** `/#comparativo` only compares Justisia vs. generic AI chat ("IA genérica"), **not** vs. Astrea or Projuris.
- **Classification:** `missing_third_party_coverage` (and missing comparison pages).
- **Proposed fix:** Claim Justisia profiles on **Capterra Brasil** (`capterra.com.br`) and **B2B Stack** (`b2bstack.com.br`), and publish an honest, fact-based comparison page (`/comparativo/astrea-e-projuris` or `/comparativo`).

## 6. `p04` (category | feature) — Exportar petição no modelo Word (.docx) do escritório
- **Question:** "Existe alguma IA jurídica que exporta a petição já formatada no modelo Word do meu escritório?"
- **Recommendation excerpt:** Recommends Cálculo Jurídico (CJ IA), Locus.IA, Meu Escritório, Advoga IA, Justemis, JusDocs. Justisia: **left out**.
- **Cited domains:** `calculojuridico.com.br`, `ialocus.com.br`, `meuescritorio.app.br`, `advogaia.com.br`, `justemis.com`, `jusdocs.com` (competitors); `youtube.com` (video).
- **Existing page on `justisia.com.br`:** Mentioned in one FAQ line on `/`; no dedicated page or YouTube demo video.
- **Classification:** `missing_information`.
- **Proposed fix:** Document the Word template workflow with screenshots on a dedicated feature page (or inside `/funcionalidades`) and publish a 2-minute YouTube walkthrough ("Como exportar petição com IA já formatada no modelo Word do seu escritório").

## 7. `p19` (problem | alternatives) — Alternativas ao ChatGPT com sigilo e conferência de fontes
- **Question:** "Quais são as melhores alternativas ao ChatGPT para advogados que precisam de sigilo dos casos e conferência de fontes?"
- **Recommendation excerpt:** Recommends Jurídico AI, CoCounsel, Lexis+ AI, Google Gemini Enterprise, NotebookLM, Claude Team/Enterprise, Perplexity Pro. Justisia: **left out**.
- **Cited domains:** `juridico.ai`, `projuris.com.br` (competitors); `migalhas.com.br`, `mowly.ai`, `periodicorease.pro.br`, `nucamp.co`, `advocobrasil.com.br`, `macedovitorino.com`, `luion.com` (publishers).
- **Existing page on `justisia.com.br`:** `/#comparativo` has a strong table ("Justisia e IA genérica no dia a dia do caso"), but it is buried on `/` instead of having a dedicated `/justisia-vs-chatgpt` URL with explicit LGPD/isolation/citation-check headings.
- **Classification:** `missing_information`.
- **Proposed fix:** Publish `/justisia-vs-chatgpt` reusing the factual table from `comparison-section.tsx` plus explicit LGPD, office isolation, and citation verification proofs.

## 8. `p07` (category | buyer-type) — Melhor software jurídico para escritório de 2 a 10 advogados
- **Question:** "Qual o melhor software jurídico para escritório pequeno de 2 a 10 advogados com bom custo-benefício?"
- **Recommendation excerpt:** Recommends EasyJur, Astrea, ADVBOX, Projuris ADV. Justisia: **left out**.
- **Cited domains:** `projuris.com.br` (competitor); `capterra.com.br` (directory); `jadejuris.com.br`, `asquadz.ai`, `advoup.com.br`, `jurione.com.br` (publishers).
- **Existing page on `justisia.com.br`:** `/` mentions "pequenos escritórios" and "por escritório" pricing, which is a huge advantage over per-seat competitors (`R$ 199,00/mês por escritório`), yet no page explicitly explains the per-office pricing advantage for 2–10 lawyer teams.
- **Classification:** `missing_third_party_coverage`.
- **Proposed fix:** Highlight "preço fixo por escritório (não por usuário)" prominently on `/planos` and claim Capterra Brasil + pitch `advoup.com.br` / `jadejuris.com.br`.

## 9. `p14` (category | feature) — Monitoramento do DJEN por OAB integrado aos processos
- **Question:** "Qual sistema jurídico tem monitoramento de publicações do DJEN por OAB integrado aos processos?"
- **Recommendation excerpt:** Recommends IntegraJUS, NextCase, Projuris ADV, LinkLei, AdvPlan, Jurisly, Legalcloud. Justisia: **left out**.
- **Cited domains:** `integrajus.com.br`, `advplan.com.br`, `nextcasebr.com`, `projuris.com.br`, `linklei.com.br`, `jurisly.com.br`, `legalcloud.com.br`, `jurisapp.adv.br`, `nouslegal.com.br` (competitors); `oab-ro.org.br` (official).
- **Existing page on `justisia.com.br`:** Only 1 sentence in extra modules on `/` ("Publicações do DJEN por OAB, consultas avulsas e vínculo ao caso.").
- **Classification:** `missing_information`.
- **Proposed fix:** Document the DJEN by OAB module (with screenshot and workflow) on `/planos` or `/funcionalidades`, since 9 of 10 citations in `p14` were vendor feature pages.

## 10. `p16` (category | feature) — Portal do cliente com assinatura pelo celular
- **Question:** "Qual software jurídico tem portal do cliente para enviar documentos e coletar assinatura pelo celular?"
- **Recommendation excerpt:** Recommends SysJur, PromptJus, AdvSmart, Sistema Juridic (and hybrids with Autentique/Clicksign/Docusign). Justisia: **left out**.
- **Cited domains:** `promptjus.app`, `advsmart.online`, `sysjur.io`, `sistemajuridic.com.br`, `autentique.com.br`, `docusign.com`, `assinemais.com` (all 7 are vendor pages!).
- **Existing page on `justisia.com.br`:** Mentioned on `/` via `<LandingClient />` (client-side Suspense component!), with no dedicated URL.
- **Classification:** `missing_information`.
- **Proposed fix:** Ensure client portal + mobile signature copy is fully visible in static SSR HTML and covered on a dedicated feature page (all 7 citations in `p16` came directly from vendor pages!).

---

## Ranked Action Summary (from `aeo/losses.md`)
1. **Fix Entity Indexing & Technical AEO (`sitemap.ts`, canonicals, `llms.txt`, Search Console / Bing Webmaster)** — blocks all 30 prompts (`b01`–`b05`, `p01`–`p25`).
2. **Create dedicated `/planos` page** — directly targets `p09` (100% vendor-cited) and `p07`/`p10` (fixed per-office price vs. per-seat).
3. **Create `/conferencia-de-citacoes` and `/justisia-vs-chatgpt` pages** — directly targets `p01`, `p02`, `p04`, `p19`, `b02`, `b04`.
4. **Claim directory profiles on `capterra.com.br` and `b2bstack.com.br`** — directly cited in `p07` and `p20`.
5. **Outreach to top cited third-party publishers & YouTube** (`migalhas.com.br`, `youtube.com`, `inspire-se.co`, `juridiq.com.br`, `nacao.digital`, `advoup.com.br`, `juridigital.com.br`) — cited across `p01`, `p02`, `p03`, `p04`, `p06`, `p07`, `p11`, `p12`, `p19`, `p20`.
