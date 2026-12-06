# Fix 01 — Technical Indexing, Sitemap & Canonicals (DRAFT — awaiting approval)

**Linked Findings:** F02, F03, F04, F05 (`aeo/site-check.json`, `aeo/accuracy.md`)
**Target Files (not yet edited):**
- `apps/web/src/app/sitemap.ts`
- `apps/web/src/app/verify/page.tsx`
- `apps/web/src/app/client/layout.tsx`
- `apps/web/src/app/page.tsx`
- `apps/web/public/llms.txt`

## 1. Update `apps/web/src/app/sitemap.ts`
Add `/sobre` and `/verify` (plus any newly created public pages like `/planos`, `/conferencia-de-citacoes`, `/justisia-vs-chatgpt`) and explicit `lastModified` dates per route:

```ts
import type { MetadataRoute } from "next";

const PUBLIC_ROUTES: Array<{ path: string; lastModified: string; priority: number }> = [
  { path: "/", lastModified: "2026-12-06", priority: 1.0 },
  { path: "/sobre", lastModified: "2026-12-06", priority: 0.8 },
  { path: "/verify", lastModified: "2026-12-06", priority: 0.6 },
  { path: "/termos-de-uso", lastModified: "2026-12-02", priority: 0.3 },
  { path: "/politica-privacidade", lastModified: "2026-12-02", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_ROUTES.map(({ path, lastModified, priority }) => ({
    url: `https://justisia.com.br${path}`,
    lastModified: new Date(lastModified),
    priority,
  }));
}
```

## 2. Add Canonical Metadata to `/verify` and `/client`
- In `apps/web/src/app/verify/page.tsx`: export `metadata` with `alternates: { canonical: `${BRAND_SITE_URL}verify` }`.
- In `apps/web/src/app/client/layout.tsx`: export `metadata` with `alternates: { canonical: `${BRAND_SITE_URL}client` }` and `robots: { index: false, follow: false }` (if `/client` is a login portal and shouldn't compete with marketing pages, or `index: true` with canonical if public).

## 3. Strengthen Entity Disambiguation in `Organization` JSON-LD (`apps/web/src/app/page.tsx`)
Add `alternateName`, `knowsAbout`, and `sameAs` (once official social/directory URLs are live):
```ts
const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${siteUrl}#org`,
  name: "Justisia",
  url: siteUrl,
  logo: `${siteUrl}icons/icon-512.png`,
  email: "contato@justisia.com.br",
  description: BRAND_CANONICAL,
  knowsAbout: [
    "Software jurídico com IA",
    "Conferência de citações jurídicas",
    "Gestão de escritórios de advocacia",
  ],
  sameAs: [
    // Add official LinkedIn, YouTube, Capterra, B2B Stack URLs once claimed
  ],
};
```

## 4. Operator Indexing Checklist (Manual)
1. Verify `justisia.com.br` in **Google Search Console** and submit `https://justisia.com.br/sitemap.xml`; request immediate indexing for `/` and `/sobre`.
2. Verify `justisia.com.br` in **Bing Webmaster Tools** (powers ChatGPT Search and Copilot) and submit `https://justisia.com.br/sitemap.xml`.
