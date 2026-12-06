import fs from "node:fs";
import path from "node:path";
import { loadPromptsFile } from "./prompts";
import type { PromptRow } from "./types";

export type SupportedEngine = "openai" | "gemini" | "anthropic" | "perplexity";

interface EngineResponse {
  text: string;
  citations: string[];
  searchQueries: string[];
  model: string;
}

export function detectConfiguredEngines(): SupportedEngine[] {
  const engines: SupportedEngine[] = [];
  if (process.env.OPENAI_API_KEY) engines.push("openai");
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY) engines.push("gemini");
  if (process.env.ANTHROPIC_API_KEY) engines.push("anthropic");
  if (process.env.PERPLEXITY_API_KEY) engines.push("perplexity");
  return engines;
}

async function queryOpenAI(prompt: string): Promise<EngineResponse> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set.");
  const model = process.env.AEO_OPENAI_MODEL || "gpt-4o-mini";

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      tools: [{ type: "web_search" }],
      input: prompt,
    }),
  });
  if (!res.ok) {
    throw new Error(`OpenAI API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    output_text?: string;
    output?: Array<{
      type?: string;
      action?: { query?: string; queries?: string[] };
      content?: Array<{
        type?: string;
        text?: string;
        annotations?: Array<{ type?: string; url?: string }>;
      }>;
    }>;
  };

  const textParts: string[] = [];
  const citations = new Set<string>();
  const queries = new Set<string>();

  for (const item of data.output ?? []) {
    if (item.type === "web_search_call") {
      if (item.action?.query) queries.add(item.action.query);
      for (const q of item.action?.queries ?? []) queries.add(q);
    }
    for (const content of item.content ?? []) {
      if (content.text) textParts.push(content.text);
      for (const ann of content.annotations ?? []) {
        if (ann.url) citations.add(ann.url);
      }
    }
  }

  return {
    text: textParts.join("\n\n").trim() || data.output_text || "",
    citations: [...citations],
    searchQueries: [...queries],
    model,
  };
}

async function queryGemini(prompt: string): Promise<EngineResponse> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY is not set.");
  const model = process.env.AEO_GEMINI_MODEL || "gemini-2.5-flash";

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
      }),
    },
  );
  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      groundingMetadata?: {
        webSearchQueries?: string[];
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  };

  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  const queries = cand?.groundingMetadata?.webSearchQueries ?? [];
  const citations = (cand?.groundingMetadata?.groundingChunks ?? [])
    .map((c) => c.web?.uri)
    .filter((u): u is string => Boolean(u));

  return {
    text,
    citations: Array.from(new Set(citations)),
    searchQueries: Array.from(new Set(queries)),
    model,
  };
}

async function queryAnthropic(prompt: string): Promise<EngineResponse> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.");
  const model = process.env.AEO_ANTHROPIC_MODEL || "claude-sonnet-4-5";

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }],
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Anthropic API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    content?: Array<{
      type?: string;
      text?: string;
      name?: string;
      input?: { query?: string };
      citations?: Array<{ url?: string }>;
    }>;
  };

  const textParts: string[] = [];
  const citations = new Set<string>();
  const queries = new Set<string>();

  for (const block of data.content ?? []) {
    if (block.type === "text" && block.text) textParts.push(block.text);
    if (block.type === "server_tool_use" && block.input?.query) queries.add(block.input.query);
    for (const c of block.citations ?? []) {
      if (c.url) citations.add(c.url);
    }
  }

  return {
    text: textParts.join("\n\n").trim(),
    citations: [...citations],
    searchQueries: [...queries],
    model,
  };
}

async function queryPerplexity(prompt: string): Promise<EngineResponse> {
  const apiKey = process.env.PERPLEXITY_API_KEY;
  if (!apiKey) throw new Error("PERPLEXITY_API_KEY is not set.");
  const model = process.env.AEO_PERPLEXITY_MODEL || "sonar";

  const res = await fetch("https://api.perplexity.ai/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) {
    throw new Error(`Perplexity API HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    citations?: string[];
  };

  return {
    text: data.choices?.[0]?.message?.content?.trim() ?? "",
    citations: Array.from(new Set(data.citations ?? [])),
    searchQueries: [],
    model,
  };
}

async function queryEngine(engine: SupportedEngine, prompt: string): Promise<EngineResponse> {
  switch (engine) {
    case "openai":
      return queryOpenAI(prompt);
    case "gemini":
      return queryGemini(prompt);
    case "anthropic":
      return queryAnthropic(prompt);
    case "perplexity":
      return queryPerplexity(prompt);
  }
}

function formatAnswerMarkdown(params: {
  prompt: PromptRow;
  engine: SupportedEngine;
  model: string;
  run: number;
  collectedAt: string;
  response: EngineResponse;
}): string {
  const lines: string[] = [
    "---",
    `id: ${params.prompt.id}`,
    `engine: ${params.engine}`,
    `model: ${params.model}`,
    `run: ${params.run}`,
    `collected_at: ${params.collectedAt}`,
    `group: ${params.prompt.group}`,
    `type: ${params.prompt.type}`,
    "---",
    "",
    `# ${params.prompt.id}: ${params.prompt.question}`,
    "",
    params.response.text,
    "",
  ];

  if (params.response.searchQueries.length > 0) {
    lines.push("## Search Queries");
    for (const q of params.response.searchQueries) {
      lines.push(`- ${q}`);
    }
    lines.push("");
  }

  if (params.response.citations.length > 0) {
    lines.push("## Citations");
    for (const u of params.response.citations) {
      lines.push(`- ${u}`);
    }
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}

export interface CollectOptions {
  aeoDir: string;
  engines: SupportedEngine[];
  date: string;
  runs: number;
  onlyIds?: string[];
  overwrite?: boolean;
}

export async function collectAnswers(options: CollectOptions): Promise<{
  savedFiles: string[];
  skippedExisting: number;
  errors: Array<{ engine: string; id: string; run: number; error: string }>;
}> {
  const prompts = loadPromptsFile(path.join(options.aeoDir, "prompts.md"));
  const selected = options.onlyIds?.length
    ? prompts.filter((p) => options.onlyIds!.includes(p.id))
    : prompts;

  const savedFiles: string[] = [];
  let skippedExisting = 0;
  const errors: Array<{ engine: string; id: string; run: number; error: string }> = [];

  for (const engine of options.engines) {
    const engineDir = path.join(options.aeoDir, "runs", options.date, engine);
    fs.mkdirSync(engineDir, { recursive: true });

    for (const prompt of selected) {
      for (let run = 1; run <= options.runs; run += 1) {
        const fileName = options.runs > 1 ? `${prompt.id}-r${run}.md` : `${prompt.id}.md`;
        const filePath = path.join(engineDir, fileName);
        if (!options.overwrite && fs.existsSync(filePath)) {
          skippedExisting += 1;
          continue;
        }
        try {
          const response = await queryEngine(engine, prompt.question);
          const content = formatAnswerMarkdown({
            prompt,
            engine,
            model: response.model,
            run,
            collectedAt: new Date().toISOString(),
            response,
          });
          fs.writeFileSync(filePath, content, "utf-8");
          savedFiles.push(filePath);
        } catch (err) {
          errors.push({
            engine,
            id: prompt.id,
            run,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  }

  return { savedFiles, skippedExisting, errors };
}
