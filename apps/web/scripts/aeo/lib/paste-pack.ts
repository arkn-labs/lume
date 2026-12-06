import fs from "node:fs";
import path from "node:path";
import { loadPromptsFile } from "./prompts";
import type { BrandConfig } from "./types";

export interface PastePackOptions {
  aeoDir: string;
  date?: string;
  engines?: string[];
}

export function generatePastePack(options: PastePackOptions): {
  pastePackPath: string;
  runManualPath?: string;
  promptCount: number;
} {
  const brand = JSON.parse(
    fs.readFileSync(path.join(options.aeoDir, "brand.json"), "utf-8"),
  ) as BrandConfig;
  const prompts = loadPromptsFile(path.join(options.aeoDir, "prompts.md"));
  const engines = options.engines ?? ["chatgpt", "gemini", "perplexity", "claude", "copilot", "google-ai"];
  const dateStr = options.date ?? new Date().toISOString().slice(0, 10);
  const saveBase = options.date ? `aeo/runs/${dateStr}` : "aeo/answers";

  const discovery = prompts.filter((p) => !p.isBranded);
  const branded = prompts.filter((p) => p.isBranded);

  const lines: string[] = [
    `# AEO Paste Pack — ${brand.brand} (${dateStr})`,
    "",
    "Use clean/incognito sessions (no prior chat history or custom memory) with web search enabled.",
    `Target engines: ${engines.join(", ")}.`,
    "",
    "## Where to save answers",
    `- Save each answer as \`${saveBase}/<engine>/<id>.md\` (for repeated runs: \`${saveBase}/<engine>/<id>-r1.md\`, \`-r2.md\`, \`-r3.md\`).`,
    "- Include the full answer text and copy every cited URL at the bottom under `## Citations`.",
    "- If the engine exposes web search queries (query fan-out), list them under `## Search Queries`.",
    "",
    "## Discovery Prompts (Unbranded)",
    "",
  ];

  for (const p of discovery) {
    lines.push(`### ${p.id} [${p.group} | ${p.type}${p.capability ? ` | ${p.capability}` : ""}]`);
    lines.push("```text");
    lines.push(p.question);
    lines.push("```");
    lines.push("");
  }

  lines.push("## Branded Prompts (Tracked Separately)");
  lines.push("");
  for (const p of branded) {
    lines.push(`### ${p.id} [branded | ${p.type}]`);
    lines.push("```text");
    lines.push(p.question);
    lines.push("```");
    lines.push("");
  }

  const content = `${lines.join("\n")}\n`;
  const pastePackPath = path.join(options.aeoDir, "paste-pack.md");
  fs.writeFileSync(pastePackPath, content, "utf-8");

  let runManualPath: string | undefined;
  if (options.date) {
    const runDir = path.join(options.aeoDir, "runs", dateStr);
    fs.mkdirSync(runDir, { recursive: true });
    runManualPath = path.join(runDir, "manual.md");
    fs.writeFileSync(runManualPath, content, "utf-8");
  }

  return { pastePackPath, runManualPath, promptCount: prompts.length };
}
