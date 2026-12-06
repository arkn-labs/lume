import fs from "node:fs";
import type {
  BrandConfig,
  PromptFit,
  PromptGroup,
  PromptRow,
  PromptValidationIssue,
  PromptValidationResult,
} from "./types";

const PROMPT_ID_RE = /^[pb]\d+$/i;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsTerm(text: string, term: string): boolean {
  const normText = normalizeText(text);
  const normTerm = normalizeText(term).trim();
  if (!normTerm) return false;
  const pattern = new RegExp(`(?<![a-z0-9])${escapeRegExp(normTerm)}(?![a-z0-9])`, "i");
  return pattern.test(normText);
}

function parseGroup(raw: string, isBranded: boolean): PromptGroup {
  const norm = normalizeText(raw).trim();
  if (isBranded || norm === "branded" || norm === "marca") return "branded";
  if (norm === "problem" || norm === "problema" || norm === "buyer" || norm === "comprador") {
    return "problem";
  }
  return "category";
}

function parseFit(raw: string): PromptFit {
  const norm = normalizeText(raw).trim();
  if (norm === "non-fit" || norm === "nao-fit" || norm === "no") return "non-fit";
  if (norm === "low-fit" || norm === "parcial") return "low-fit";
  return "fit";
}

/**
 * Parses `aeo/prompts.md` markdown tables.
 * Supported column layouts:
 * - Full 8-col layout: | ID | Pergunta | Job | Capacidade | Tipo | Grupo | Contexto | Fit |
 * - Compact 4-col layout: | ID | Pergunta | Tipo | Grupo |
 */
export function parsePromptsMarkdown(markdown: string): PromptRow[] {
  const rows: PromptRow[] = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());

    if (cells.length < 2) continue;
    const id = cells[0].toLowerCase();
    if (!PROMPT_ID_RE.test(id)) continue;

    const isBranded = id.startsWith("b");
    if (cells.length >= 6) {
      rows.push({
        id,
        question: cells[1],
        job: cells[2] ?? "",
        capability: cells[3] ?? "",
        type: cells[4] ?? (isBranded ? "branded" : "best"),
        group: parseGroup(cells[5] ?? "", isBranded),
        buyerContext: cells[6] ?? "",
        fit: parseFit(cells[7] ?? "fit"),
        isBranded,
      });
    } else {
      rows.push({
        id,
        question: cells[1],
        job: "",
        capability: "",
        type: cells[2] ?? (isBranded ? "branded" : "best"),
        group: parseGroup(cells[3] ?? "", isBranded),
        buyerContext: cells[4] ?? "",
        fit: "fit",
        isBranded,
      });
    }
  }
  return rows;
}

export function loadPromptsFile(filePath: string): PromptRow[] {
  if (!fs.existsSync(filePath)) return [];
  return parsePromptsMarkdown(fs.readFileSync(filePath, "utf-8"));
}

export function collectBrandAndCompetitorTerms(brand: BrandConfig): {
  brandTerms: string[];
  competitorTerms: string[];
  categoryTerms: string[];
} {
  const brandTerms = [brand.brand, ...(brand.aliases ?? [])].filter(Boolean);
  const competitorTerms: string[] = [];
  for (const [name, entry] of Object.entries(brand.competitors ?? {})) {
    competitorTerms.push(name);
    if (typeof entry !== "string" && entry.aliases) {
      competitorTerms.push(...entry.aliases);
    }
  }
  const categoryTerms = [...(brand.banned_category_terms ?? [])].filter(Boolean);
  return { brandTerms, competitorTerms, categoryTerms };
}

/**
 * Validates the prompt set against the AEO playbook rules:
 * 1. No duplicate IDs.
 * 2. Discovery prompts (pNN) must never name the brand or its aliases.
 * 3. Problem-group prompts must never contain banned category jargon or competitor names.
 * 4. Branded prompts (bNN) must name the brand (or an alias).
 * 5. Warns if problem/category balance or total count is off.
 */
export function validatePrompts(
  prompts: PromptRow[],
  brand: BrandConfig,
): PromptValidationResult {
  const issues: PromptValidationIssue[] = [];
  const seenIds = new Set<string>();
  const { brandTerms, competitorTerms, categoryTerms } = collectBrandAndCompetitorTerms(brand);

  let discoveryCount = 0;
  let brandedCount = 0;
  let categoryCount = 0;
  let problemCount = 0;

  for (const row of prompts) {
    if (seenIds.has(row.id)) {
      issues.push({
        id: row.id,
        severity: "error",
        rule: "unique-id",
        message: `Duplicate prompt ID "${row.id}". IDs must be unique and frozen.`,
      });
    }
    seenIds.add(row.id);

    if (!row.question.trim()) {
      issues.push({
        id: row.id,
        severity: "error",
        rule: "non-empty-question",
        message: `Prompt "${row.id}" has an empty question.`,
      });
      continue;
    }

    if (row.isBranded) {
      brandedCount += 1;
      const namesBrand = brandTerms.some((t) => containsTerm(row.question, t));
      if (!namesBrand) {
        issues.push({
          id: row.id,
          severity: "warning",
          rule: "branded-names-brand",
          message: `Branded prompt "${row.id}" does not mention "${brand.brand}" or any alias.`,
        });
      }
      continue;
    }

    discoveryCount += 1;
    if (row.group === "problem") {
      problemCount += 1;
    } else {
      categoryCount += 1;
    }

    for (const term of brandTerms) {
      if (containsTerm(row.question, term)) {
        issues.push({
          id: row.id,
          severity: "error",
          rule: "discovery-no-brand",
          message: `Discovery prompt "${row.id}" contains brand term "${term}". Move to branded list (bNN) or rewrite.`,
        });
      }
    }

    if (row.group === "problem") {
      for (const term of categoryTerms) {
        if (containsTerm(row.question, term)) {
          issues.push({
            id: row.id,
            severity: "error",
            rule: "problem-no-category-jargon",
            message: `Problem prompt "${row.id}" contains banned category term "${term}". Rewrite in plain buyer words.`,
          });
        }
      }
      for (const term of competitorTerms) {
        if (containsTerm(row.question, term)) {
          issues.push({
            id: row.id,
            severity: "error",
            rule: "problem-no-competitor",
            message: `Problem prompt "${row.id}" contains competitor name "${term}". Remove competitor names from problem prompts.`,
          });
        }
      }
    }
  }

  if (discoveryCount < 15) {
    issues.push({
      id: "_set",
      severity: "warning",
      rule: "min-discovery-count",
      message: `Only ${discoveryCount} discovery prompts found; the playbook recommends 20-25.`,
    });
  }

  if (discoveryCount > 0 && problemCount === 0) {
    issues.push({
      id: "_set",
      severity: "warning",
      rule: "needs-problem-group",
      message: "No 'problem' group prompts found. Split prompts into 'category' and 'problem' groups to measure the buyer-words gap.",
    });
  }

  const hasErrors = issues.some((issue) => issue.severity === "error");
  return {
    valid: !hasErrors,
    totalPrompts: prompts.length,
    discoveryCount,
    brandedCount,
    categoryCount,
    problemCount,
    issues,
  };
}
