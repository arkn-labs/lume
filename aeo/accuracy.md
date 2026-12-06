# Factual Accuracy & Entity Recognition Audit (`aeo/accuracy.md`)

**Baseline run:** `2026-12-06` (`google-ai`, branded prompts `b01`–`b05`).
**Critical Verdict:** AI search does **not yet recognize Justisia (`justisia.com.br`) as a known software entity** (0/5 branded prompts cited `justisia.com.br`). Because the rebranding to Justisia occurred on 2026-12-02 (4 days before this audit), search indexes have not yet associated "Justisia" with `justisia.com.br`, causing severe entity collisions.

## Claim-by-Claim Audit

| Prompt ID | What AI Said About Justisia | Live Truth (`justisia.com.br`) | Verdict | Source of Error |
| --- | --- | --- | --- | --- |
| `b01` | Interpreted "Justisia" as a misspelling of ***Justicia*** (medicinal plants *Justicia pectoralis* / Chambá and *Justicia adhatoda* for cough/asthma) or **Justiça**. | Justisia (`justisia.com.br`) is a Brazilian legal AI software company for solo lawyers and small law firms. | **WRONG (Entity Collision)** | Zero indexed entity authority for "Justisia" yet; botanical Wikipedia/academic pages dominate. |
| `b02` | Treated "Justisia" as generic "justiça" and described manual court lookup; asked user to clarify if "Justisia" is a specific software. | Justisia checks every citation against its source and marks each one inline (`confere`, `sustenta em parte`, `não tem fonte`, `contradiz`). | **MISSING ENTITY** | No dedicated indexed page for citation verification; homepage not yet surfaced for branded queries. |
| `b03` | Confused "Justisia" with **Jus IA (Jusbrasil)**, **Justemis**, **Jusfy** (citing R$ 40–80/mo), **Processei.ia** (14-day free trial), and US portal **Justia**. | Plano Justisia is **R$ 199,00/mês por escritório** with **14 dias grátis sem cartão**, PIX or card, no lock-in (`apps/web/src/app/page.tsx`). | **WRONG (Competitor Confusion)** | No dedicated `/planos` URL; lookalike brand names (`Jus IA`, `Justemis`, `Jusfy`, `Justia`) own the SERP. |
| `b04` | Discussed generic Brazilian legal AIs (Jus IA, Jurídico AI) vs. ChatGPT and cited lookalike domain **`juristia.com.br`**. | Justisia has an explicit comparison table on `/#comparativo` contrasting Justisia vs. generic AI chat. | **MISSING + LOOKALIKE COLLISION** | `juristia.com.br` is already indexed; `justisia.com.br` has no standalone `/justisia-vs-chatgpt` page. |
| `b05` | Did not recognize Justisia; gave generic LGPD/encryption checklist and told user to check Terms of Use and Privacy Policy. | Justisia isolates data per office, uses server-side sessions, role-based access, and permission modes with confirmation before actions (`/politica-privacidade`, `/termos-de-uso`, `/sobre`). | **MISSING ENTITY** | No dedicated `/seguranca` page or third-party trust citations. |

## Priority Fixes Before Publishing Generic Content

1. **Establish the Entity ("Justisia — Software Jurídico com IA")** across external authoritative surfaces so search engines disambiguate `Justisia` from *Justicia* (plant), *Justiça*, *Justia*, and *juristia.com.br`:
   - Submit `https://justisia.com.br/sitemap.xml` in **Google Search Console** and **Bing Webmaster Tools** (Bing powers ChatGPT/Copilot search!).
   - Add `sameAs` links (LinkedIn, YouTube, GitHub/X, Capterra, B2B Stack) to the `Organization` JSON-LD schema on `apps/web/src/app/page.tsx`.
   - Ensure `https://justisia.com.br/sobre` is in `sitemap.ts` with `<lastmod>` dates and `Organization` + `AboutPage` schema.
2. **Create canonical, crawlable answer pages for every branded question (`b01`–`b05`):**
   - `/sobre` (already exists — add to `sitemap.ts` and strengthen disambiguation copy)
   - `/planos` (answers `b03` and `p09` with exact `R$ 199,00/mês` and `14 dias grátis sem cartão`)
   - `/conferencia-de-citacoes` (answers `b02`, `p01`, `p02`)
   - `/justisia-vs-chatgpt` (answers `b04` and `p19`)
