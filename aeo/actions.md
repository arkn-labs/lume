# Ranked AEO Action Plan — Justisia (`aeo/actions.md`)

Every action below links directly to numbered findings in `aeo/findings.md` and specific pages/URLs. Existing pages are prioritized before creating new ones.

## Pass 1 — Primary Ranked Actions

| Rank | Action | Target Page / URL | Linked Findings | Expected Impact (Prompt IDs) |
| --- | --- | --- | --- | --- |
| 1 | **Fix `sitemap.ts`, add `<lastmod>`, add `/sobre` + `/verify`, add canonicals on `/verify` & `/client`, and add `sameAs` to `Organization` JSON-LD** | `apps/web/src/app/sitemap.ts`, `apps/web/src/app/verify/page.tsx`, `apps/web/src/app/client/layout.tsx`, `apps/web/src/app/page.tsx`, `apps/web/public/llms.txt` | F02, F03, F04, F05 | Unblocks indexing & entity disambiguation across all 30 prompts (`b01`–`b05`, `p01`–`p25`) |
| 2 | **Submit `sitemap.xml` to Google Search Console & Bing Webmaster Tools** (manual operator step) | `https://justisia.com.br/sitemap.xml` | F02, F03, F04 | Accelerates indexing for Google AI Mode/Gemini AND ChatGPT/Copilot (which rely on Bing) |
| 3 | **Create dedicated `/planos` page** highlighting `R$ 199,00/mês por escritório` (fixed per-office price, not per-seat), `14 dias grátis sem cartão`, PIX/cartão, `sem fidelidade`, and extra modules | `apps/web/src/app/planos/page.tsx` (new), linked from `sitemap.ts` + `llms.txt` + `/` | F03, F07, F10 | Directly targets `b03`, `p09` (100% vendor-cited), `p07`, `p10` |
| 4 | **Create dedicated `/conferencia-de-citacoes` page** showing how Justisia checks every law and judgment against the source (`confere`, `sustenta em parte`, `não tem fonte`, `contradiz`) with real screenshots and workflow steps | `apps/web/src/app/conferencia-de-citacoes/page.tsx` (new) | F01, F07, F11 | Directly targets `b02`, `p01`, `p02`, `p03` (Justisia's core differentiator) |
| 5 | **Create dedicated `/justisia-vs-chatgpt` comparison page** expanding `apps/web/src/components/landing/comparison-section.tsx` with explicit LGPD, office isolation, Word `.docx` template export, and citation verification proofs | `apps/web/src/app/justisia-vs-chatgpt/page.tsx` (new) | F03, F07, F09 | Directly targets `b04`, `b05`, `p04`, `p19` |
| 6 | **Claim software directory profiles on Capterra Brasil and B2B Stack** using the exact canonical description (`BRAND_CANONICAL`) and accurate pricing (`R$ 199,00/mês`, 14 dias grátis sem cartão) | `https://capterra.com.br`, `https://b2bstack.com.br` | F02, F08, F09 | Directly cited in `p07` and `p20`; builds third-party entity disambiguation |
| 7 | **Publish 3 short YouTube walkthrough videos (2–3 min each)** targeting high-citation video prompts: (a) conferir citações antes do protocolo, (b) exportar petição no modelo Word `.docx` do escritório, (c) ler PDFs digitalizados de autos e montar cronologia + peça | `https://youtube.com` | F09, F10 | `youtube.com` was cited in 4 discovery answers (`p03`, `p04`, `p11`, `p17`) + 3 branded answers |
| 8 | **Pitch editorial inclusion / review to top AI-cited Brazilian legaltech publishers** | `migalhas.com.br` (5 citations), `inspire-se.co` (3), `juridiq.com.br` (3), `nacao.digital` (2), `juridigital.com.br` (2), `advoup.com.br` (2), `alura.com.br` (2) | F01, F08, F09 | Third-party coverage across `p01`, `p02`, `p03`, `p06`, `p07`, `p12`, `p19`, `p20` |

## Pass 2 — Unused Findings Recovery

Checking `aeo/findings.md` for findings not fully addressed in Pass 1:

- **F07 + F10 (Missed feature pages for DJEN + Portal do Cliente + Leitura de Autos PDF):** `p14` (DJEN por OAB) and `p16` (Portal do cliente + assinatura pelo celular) were almost 100% vendor-cited, and `p11` (ler PDFs digitalizados e montar cronologia) was won by NotebookLM.
  - **Added Action 9:** Add a dedicated `/funcionalidades` hub (or individual pages `/djen`, `/portal-do-cliente`) documenting Cofre/OCR + Cronologia, DJEN por OAB, Portal do cliente com assinatura no celular, Honorários, Calculadoras, and Modo de Permissão (confirming actions before sending/deleting — directly targeting `p24` and `p25` from **F12**!).
- **F10 (Reddit presence for `p10`):** `reddit.com` was cited directly in `p10` (small 4-lawyer team avoiding per-seat fees).
  - **Added Action 10:** Monitor and participate genuinely (non-spam, transparent affiliation) in Brazilian legal discussions on Reddit (`r/direito`, `r/ConselhosLegais`) when lawyers ask about consolidating tools or avoiding per-seat pricing.
- **F06 (Preserve existing SSR strength):** Keep all new landing/feature copy rendered in Server Components (never behind client-only Suspense fallbacks like `<LandingClient />` with `fallback={null}`), so raw HTML crawlers always see full feature copy.
