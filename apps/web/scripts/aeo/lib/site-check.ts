import fs from "node:fs";
import path from "node:path";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const ROBOTS_TOKENS: Record<string, "search" | "grounding" | "training"> = {
  "OAI-SearchBot": "search",
  "ChatGPT-User": "search",
  GPTBot: "training",
  PerplexityBot: "search",
  "Perplexity-User": "search",
  "Claude-SearchBot": "search",
  "Claude-User": "search",
  ClaudeBot: "training",
  Googlebot: "search",
  "Google-Extended": "grounding",
  Bingbot: "search",
  DuckAssistBot: "search",
  "MistralAI-User": "search",
  "Meta-ExternalAgent": "training",
  Amazonbot: "training",
  "Applebot-Extended": "training",
};

export const CRAWLER_UAS: Record<string, string> = {
  "OAI-SearchBot":
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot",
  "ChatGPT-User":
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  GPTBot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot",
  PerplexityBot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  "Perplexity-User":
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
  ClaudeBot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  "Claude-User":
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  Googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  Bingbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36",
  "Meta-ExternalAgent":
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  Amazonbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36",
  DuckAssistBot: "DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)",
  "MistralAI-User":
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)",
};

export const CDN_CAVEAT =
  "The CDN test sends each crawler's user agent from your own IP address. Cloudflare and other CDNs verify real bots by their IP addresses, so this can be wrong both ways: a CDN may block a spoofed bot while letting the real one in, or vice versa. Confirm any block in Cloudflare bot settings or server logs before changing rules.";

const PRICE_RE =
  /(?:R\$\s?\d[\d.,]*|[$€£]\s?\d[\d.,]*|\d[\d.,]*\s?(?:BRL|USD|EUR|GBP))/gi;

interface FetchResult {
  status: number | null;
  headers: Record<string, string>;
  body: string;
  finalUrl: string;
  error?: string;
}

async function fetchUrl(url: string, ua = BROWSER_UA, timeoutMs = 15_000): Promise<FetchResult> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": ua,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
        redirect: "follow",
        signal: controller.signal,
      });
      const body = await res.text();
      const headers: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });
      return {
        status: res.status,
        headers,
        body: body.slice(0, 5_000_000),
        finalUrl: res.url || url,
      };
    } catch (err) {
      if (attempt === 1) {
        return {
          status: null,
          headers: {},
          body: "",
          finalUrl: url,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return { status: null, headers: {}, body: "", finalUrl: url, error: "unknown fetch error" };
}

interface ParsedHtml {
  text: string;
  title: string;
  description: string;
  canonical: string | null;
  noindex: boolean;
  jsonLdTypes: string[];
  links: string[];
}

export function parseHtmlSummary(html: string, baseUrl: string): ParsedHtml {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const description = descMatch ? descMatch[1].trim() : "";

  const canonicalMatch =
    html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i) ??
    html.match(/<link[^>]+href=["']([^"']*)["'][^>]+rel=["']canonical["']/i);
  const canonical = canonicalMatch ? canonicalMatch[1].trim() : null;

  const robotsMetas = [...html.matchAll(/<meta[^>]+name=["']robots["'][^>]*>/gi)].map((m) => m[0]);
  const noindex = robotsMetas.some((tag) => /noindex/i.test(tag));

  const jsonLdTypes: string[] = [];
  for (const match of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const parsed = JSON.parse(match[1]) as { "@type"?: string | string[] };
      const types = Array.isArray(parsed["@type"])
        ? parsed["@type"]
        : parsed["@type"]
          ? [parsed["@type"]]
          : [];
      for (const t of types) {
        if (!jsonLdTypes.includes(t)) jsonLdTypes.push(t);
      }
    } catch {
      // ignore malformed json-ld
    }
  }

  const links: string[] = [];
  for (const match of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    try {
      const resolved = new URL(match[1], baseUrl).toString();
      if (resolved.startsWith("http")) links.push(resolved);
    } catch {
      // ignore invalid URLs
    }
  }

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  return { text: stripped, title, description, canonical, noindex, jsonLdTypes, links };
}

interface RobotsRule {
  allow: boolean;
  path: string;
}

export function parseRobotsTxt(content: string): Map<string, RobotsRule[]> {
  const rules = new Map<string, RobotsRule[]>();
  let currentAgents: string[] = [];
  let seenRuleSinceAgent = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      if (seenRuleSinceAgent) {
        currentAgents = [];
        seenRuleSinceAgent = false;
      }
      currentAgents.push(value.toLowerCase());
    } else if ((key === "allow" || key === "disallow") && currentAgents.length > 0) {
      seenRuleSinceAgent = true;
      for (const agent of currentAgents) {
        const list = rules.get(agent) ?? [];
        list.push({ allow: key === "allow", path: value });
        rules.set(agent, list);
      }
    }
  }

  return rules;
}

export function isPathBlockedByRobots(
  rulesMap: Map<string, RobotsRule[]>,
  token: string,
  checkPath: string,
): boolean {
  const specific = rulesMap.get(token.toLowerCase());
  const rules = specific ?? rulesMap.get("*") ?? [];
  let bestLen = -1;
  let bestAllow = true;

  for (const rule of rules) {
    if (!rule.path) continue;
    const prefix = rule.path.replace(/\*.*$/, "");
    if (checkPath.startsWith(prefix) && rule.path.length > bestLen) {
      bestLen = rule.path.length;
      bestAllow = rule.allow;
    }
  }
  return !bestAllow;
}

function looksChallenged(status: number | null, headers: Record<string, string>, body: string): boolean {
  if (status === null) return false;
  if ([401, 403, 429, 503].includes(status)) return true;
  if (headers["cf-mitigated"] === "challenge") return true;
  const snippet = body.slice(0, 4000).toLowerCase();
  return (
    snippet.includes("just a moment...") ||
    snippet.includes("attention required! | cloudflare") ||
    snippet.includes("verify you are human")
  );
}

export interface SiteCheckOptions {
  domain: string;
  pricingPath?: string;
  crawlLimit?: number;
  outPath?: string;
}

export interface SiteCheckReport {
  checked_at: string;
  domain: string;
  base_url: string;
  homepage: {
    status: number | null;
    final_url: string;
    title: string;
    description: string;
    canonical: string | null;
    noindex: boolean;
    raw_html_text_chars: number;
    json_ld_types: string[];
    prices_in_raw_html: string[];
  };
  robots_txt: {
    status: number | null;
    blocked_paths: Record<string, string[]>;
  };
  crawler_fetch: Record<string, { status: number | null; challenged?: boolean; error?: string }>;
  crawler_fetch_caveat: string;
  llms_txt: {
    status: number | null;
    present: boolean;
    lines: number;
  };
  pricing_page: {
    url: string;
    status: number | null;
    raw_html_text_chars: number;
    prices_in_raw_html: string[];
  };
  sitemap: {
    sitemaps_found: string[];
    urls_counted: number;
    urls_with_lastmod: number;
    distinct_lastmod_dates: number;
    urls: string[];
  };
  crawl: Array<{
    url: string;
    status: number | null;
    noindex: boolean;
    canonical: string | null;
    raw_html_text_chars: number;
    title: string;
  }>;
  problems: string[];
  could_not_fetch: string[];
}

export async function runSiteCheck(options: SiteCheckOptions): Promise<SiteCheckReport> {
  const cleanDomain = options.domain
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .trim();
  const baseUrl = `https://${cleanDomain}`;
  const pricingPath = options.pricingPath ?? "/";
  const crawlLimit = options.crawlLimit ?? 40;

  const problems: string[] = [];
  const couldNotFetch: string[] = [];

  // 1. Homepage
  const homeRes = await fetchUrl(`${baseUrl}/`);
  const homeParsed =
    homeRes.status === 200
      ? parseHtmlSummary(homeRes.body, homeRes.finalUrl)
      : { text: "", title: "", description: "", canonical: null, noindex: false, jsonLdTypes: [], links: [] };
  const homePrices = [...new Set(homeParsed.text.match(PRICE_RE) ?? [])].slice(0, 12);

  if (homeRes.status === null) {
    couldNotFetch.push(`${baseUrl}/: ${homeRes.error ?? "network error"}`);
  } else if (homeRes.status !== 200) {
    problems.push(`Homepage ${baseUrl}/ returned HTTP ${homeRes.status}.`);
  } else {
    if (homeParsed.noindex) problems.push("Homepage has a noindex meta tag.");
    if (!homeParsed.canonical) problems.push("Homepage is missing a canonical link tag.");
    if (homeParsed.text.length < 300) {
      problems.push(
        `Homepage raw HTML only contains ${homeParsed.text.length} text characters (possible client-only rendering).`,
      );
    }
    if (homeParsed.jsonLdTypes.length === 0) {
      problems.push("Homepage has no JSON-LD structured data.");
    }
  }

  // 2. robots.txt
  const robotsRes = await fetchUrl(`${baseUrl}/robots.txt`);
  const robotsRules = robotsRes.status === 200 ? parseRobotsTxt(robotsRes.body) : new Map();
  const blockedPaths: Record<string, string[]> = {};
  const checkPaths = ["/", pricingPath, "/sobre"].filter((p, i, arr) => arr.indexOf(p) === i);

  if (robotsRes.status === null) {
    couldNotFetch.push(`${baseUrl}/robots.txt: ${robotsRes.error ?? "network error"}`);
  } else if (robotsRes.status === 200) {
    for (const [token, role] of Object.entries(ROBOTS_TOKENS)) {
      const blocked = checkPaths.filter((p) => isPathBlockedByRobots(robotsRules, token, p));
      if (blocked.length > 0) {
        blockedPaths[token] = blocked;
        if (role === "search" || role === "grounding") {
          problems.push(
            `robots.txt blocks ${token} (${role}) on ${blocked.join(", ")}. AI search engines may not cite those pages.`,
          );
        }
      }
    }
  } else {
    problems.push(`robots.txt returned HTTP ${robotsRes.status}.`);
  }

  // 3. Crawler UA fetch test
  const crawlerFetch: SiteCheckReport["crawler_fetch"] = {};
  const browserOk = homeRes.status === 200;
  for (const [name, ua] of Object.entries(CRAWLER_UAS)) {
    const res = await fetchUrl(`${baseUrl}/`, ua);
    if (res.status === null) {
      crawlerFetch[name] = { status: null, error: res.error };
      couldNotFetch.push(`homepage as ${name}: ${res.error ?? "network error"}`);
      continue;
    }
    const challenged = looksChallenged(res.status, res.headers, res.body);
    crawlerFetch[name] = { status: res.status, challenged };
    if (browserOk && challenged) {
      problems.push(
        `Homepage loads for a browser but ${name} received HTTP ${res.status} or a challenge page (verify in Cloudflare bot settings/logs).`,
      );
    }
  }

  // 4. llms.txt
  const llmsRes = await fetchUrl(`${baseUrl}/llms.txt`);
  const hasLlms =
    llmsRes.status === 200 &&
    !/^\s*<!doctype|^\s*<html/i.test(llmsRes.body) &&
    llmsRes.body.trim().length > 0;
  if (!hasLlms) {
    problems.push(`/llms.txt is missing or returned HTTP ${llmsRes.status ?? "error"}.`);
  }

  // 5. Pricing page
  const pricingUrl = `${baseUrl}${pricingPath.startsWith("/") ? pricingPath : `/${pricingPath}`}`;
  const pricingRes = pricingPath === "/" ? homeRes : await fetchUrl(pricingUrl);
  const pricingText =
    pricingRes.status === 200 ? parseHtmlSummary(pricingRes.body, pricingRes.finalUrl).text : "";
  const pricingPrices = [...new Set(pricingText.match(PRICE_RE) ?? [])].slice(0, 12);
  if (pricingRes.status === null) {
    couldNotFetch.push(`${pricingUrl}: ${pricingRes.error ?? "network error"}`);
  } else if (pricingRes.status !== 200) {
    problems.push(`Pricing page ${pricingUrl} returned HTTP ${pricingRes.status}.`);
  } else if (pricingPrices.length === 0) {
    problems.push(
      `No prices found in the raw HTML of ${pricingPath}. If prices are shown, they may be rendered only in JS or images.`,
    );
  }

  // 6. Sitemap
  const sitemapCandidates: string[] = [];
  if (robotsRes.status === 200) {
    for (const match of robotsRes.body.matchAll(/^sitemap:\s*(\S+)/gim)) {
      sitemapCandidates.push(match[1].trim());
    }
  }
  if (sitemapCandidates.length === 0) {
    sitemapCandidates.push(`${baseUrl}/sitemap.xml`);
  }

  const sitemapsFound: string[] = [];
  const sitemapUrls: string[] = [];
  const lastmods: string[] = [];

  for (const smUrl of sitemapCandidates) {
    const smRes = await fetchUrl(smUrl);
    if (smRes.status === null) {
      couldNotFetch.push(`${smUrl}: ${smRes.error ?? "network error"}`);
      continue;
    }
    if (smRes.status !== 200) continue;
    sitemapsFound.push(smUrl);
    for (const loc of smRes.body.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)) {
      const u = loc[1].trim();
      if (u && !sitemapUrls.includes(u)) sitemapUrls.push(u);
    }
    for (const lm of smRes.body.matchAll(/<lastmod>([\s\S]*?)<\/lastmod>/gi)) {
      const d = lm[1].trim().slice(0, 10);
      if (d) lastmods.push(d);
    }
  }

  const distinctLastmods = new Set(lastmods).size;
  if (sitemapUrls.length === 0) {
    problems.push("No sitemap URLs found (checked robots.txt and /sitemap.xml).");
  } else if (lastmods.length === 0) {
    problems.push("Sitemap has no <lastmod> dates.");
  } else if (distinctLastmods === 1 && sitemapUrls.length > 20) {
    problems.push("Every sitemap URL shares the same <lastmod> date.");
  }

  // 7. Crawl sitemap + discovered internal links (up to crawlLimit)
  const internalDiscovered = homeParsed.links.filter((u) => {
    try {
      const parsed = new URL(u);
      return (
        parsed.hostname.replace(/^www\./, "") === cleanDomain.replace(/^www\./, "") &&
        !parsed.pathname.startsWith("/api/") &&
        !parsed.pathname.startsWith("/_next/") &&
        !/\.(png|jpg|jpeg|svg|webp|ico|css|js|mjs|mp4|webm|pdf|woff|woff2|ttf|otf|webmanifest|json|xml|txt)$/i.test(
          parsed.pathname,
        )
      );
    } catch {
      return false;
    }
  });

  const toCrawl = Array.from(new Set([`${baseUrl}/`, pricingUrl, ...sitemapUrls, ...internalDiscovered])).slice(
    0,
    crawlLimit,
  );

  // Flag indexable internal public pages linked on homepage that are missing from sitemap
  const normSet = new Set(sitemapUrls.map((u) => u.replace(/\/$/, "")));
  const crawledNoindex = new Set<string>();

  const crawlRows: SiteCheckReport["crawl"] = [];
  for (const url of toCrawl) {
    const res = url === `${baseUrl}/` ? homeRes : await fetchUrl(url);
    if (res.status === null) {
      couldNotFetch.push(`${url}: ${res.error ?? "network error"}`);
      crawlRows.push({
        url,
        status: null,
        noindex: false,
        canonical: null,
        raw_html_text_chars: 0,
        title: "",
      });
      continue;
    }
    const parsed = res.status === 200 ? parseHtmlSummary(res.body, res.finalUrl) : null;
    const xRobots = res.headers["x-robots-tag"] ?? "";
    const noindex = Boolean(parsed?.noindex || /noindex/i.test(xRobots));
    if (noindex) crawledNoindex.add(url.split("?")[0].split("#")[0].replace(/\/$/, ""));
    crawlRows.push({
      url,
      status: res.status,
      noindex,
      canonical: parsed?.canonical ?? null,
      raw_html_text_chars: parsed?.text.length ?? 0,
      title: parsed?.title ?? "",
    });
    if (res.status >= 400) {
      problems.push(`Crawled page ${url} returned HTTP ${res.status}.`);
    } else if (noindex && normSet.has(url.replace(/\/$/, ""))) {
      problems.push(`Page ${url} is in sitemap.xml but returns noindex.`);
    } else if (res.status === 200 && !parsed?.canonical) {
      problems.push(`Page ${url} is missing a canonical tag.`);
    } else if (res.status === 200 && (parsed?.text.length ?? 0) < 200) {
      problems.push(`Page ${url} has very little raw HTML text (${parsed?.text.length ?? 0} chars).`);
    }
  }

  for (const link of internalDiscovered) {
    const clean = link.split("?")[0].split("#")[0].replace(/\/$/, "");
    if (
      clean !== baseUrl &&
      !normSet.has(clean) &&
      !crawledNoindex.has(clean) &&
      !/\/(sign-in|sign-up|app|client)/.test(clean)
    ) {
      problems.push(`Public page ${clean} is linked from the homepage but missing from sitemap.xml.`);
    }
  }

  const report: SiteCheckReport = {
    checked_at: new Date().toISOString(),
    domain: cleanDomain,
    base_url: baseUrl,
    homepage: {
      status: homeRes.status,
      final_url: homeRes.finalUrl,
      title: homeParsed.title,
      description: homeParsed.description,
      canonical: homeParsed.canonical,
      noindex: homeParsed.noindex,
      raw_html_text_chars: homeParsed.text.length,
      json_ld_types: homeParsed.jsonLdTypes,
      prices_in_raw_html: homePrices,
    },
    robots_txt: {
      status: robotsRes.status,
      blocked_paths: blockedPaths,
    },
    crawler_fetch: crawlerFetch,
    crawler_fetch_caveat: CDN_CAVEAT,
    llms_txt: {
      status: llmsRes.status,
      present: hasLlms,
      lines: hasLlms ? llmsRes.body.split(/\r?\n/).length : 0,
    },
    pricing_page: {
      url: pricingUrl,
      status: pricingRes.status,
      raw_html_text_chars: pricingText.length,
      prices_in_raw_html: pricingPrices,
    },
    sitemap: {
      sitemaps_found: sitemapsFound,
      urls_counted: sitemapUrls.length,
      urls_with_lastmod: lastmods.length,
      distinct_lastmod_dates: distinctLastmods,
      urls: sitemapUrls,
    },
    crawl: crawlRows,
    problems: Array.from(new Set(problems)),
    could_not_fetch: Array.from(new Set(couldNotFetch)),
  };

  if (options.outPath) {
    fs.mkdirSync(path.dirname(options.outPath), { recursive: true });
    fs.writeFileSync(options.outPath, `${JSON.stringify(report, null, 2)}\n`, "utf-8");
  }

  return report;
}
