import type { MetadataRoute } from "next";
import { BRAND_SITE_URL } from "@/lib/brand";

const PUBLIC_ROUTES: Array<{
  path: string;
  lastModified: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "", lastModified: "2026-12-06", changeFrequency: "weekly", priority: 1.0 },
  { path: "planos", lastModified: "2026-12-06", changeFrequency: "weekly", priority: 0.9 },
  { path: "conferencia-de-citacoes", lastModified: "2026-12-06", changeFrequency: "monthly", priority: 0.9 },
  { path: "justisia-vs-chatgpt", lastModified: "2026-12-06", changeFrequency: "monthly", priority: 0.9 },
  { path: "justisia-vs-claude", lastModified: "2026-12-06", changeFrequency: "monthly", priority: 0.9 },
  { path: "sobre", lastModified: "2026-12-06", changeFrequency: "monthly", priority: 0.8 },
  { path: "termos-de-uso", lastModified: "2026-12-02", changeFrequency: "yearly", priority: 0.3 },
  { path: "politica-privacidade", lastModified: "2026-12-02", changeFrequency: "yearly", priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_ROUTES.map(({ path, lastModified, changeFrequency, priority }) => ({
    url: `${BRAND_SITE_URL}${path}`,
    lastModified: new Date(lastModified),
    changeFrequency,
    priority,
  }));
}
