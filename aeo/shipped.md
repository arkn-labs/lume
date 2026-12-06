# AEO Shipped Changes Log — Justisia

Record every live change shipped for AEO (page edits, new pages, `robots.txt`, `sitemap.ts`, `llms.txt`, third-party outreach wins, or factual corrections) with URL and date so subsequent AEO runs can measure real impact.

| Date | URL / Target | Change Description | Linked Findings / Actions |
| --- | --- | --- | --- |
| 2026-12-05 | `aeo/` + `apps/web/scripts/aeo/` | Initialized Justisia AEO toolkit, skill, brand profile, and draft prompt set | Baseline setup |
| 2026-12-06 | `apps/web/src/app/sitemap.ts`, `verify/page.tsx`, `client/layout.tsx`, `page.tsx`, `public/llms.txt`, `components/landing/public-frame.tsx` | Added `/sobre`, `/planos`, `/conferencia-de-citacoes`, `/justisia-vs-chatgpt` with `lastModified` to sitemap; added canonicals to `/verify` and `/client`; enriched `Organization` JSON-LD with `knowsAbout`; updated `llms.txt` and footer links | F02, F03, F04, F05 |
| 2026-12-06 | `/planos`, `/conferencia-de-citacoes`, `/justisia-vs-chatgpt` | Created 3 SSR public pages with JSON-LD (`SoftwareApplication`, `FAQPage`) targeting high-intent buyer & branded queries | F01, F03, F07, F10, F11 |
| 2026-12-06 | `/`, `/justisia-vs-claude`, `/planos`, `/conferencia-de-citacoes`, `/justisia-vs-chatgpt`, `sitemap.ts`, `llms.txt` | Fixed duplicated `<title>` suffix, created `/justisia-vs-claude`, expanded landing comparison section highlighting full integrated office + agent with direct links to `/justisia-vs-chatgpt`, `/justisia-vs-claude`, and `/conferencia-de-citacoes`, and enabled Cloudflare Always Use HTTPS (301) | F01, F04, F07 |
