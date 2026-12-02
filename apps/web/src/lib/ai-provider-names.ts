export const AI_PROVIDERS = ["openai", "anthropic", "google", "deepseek", "inception", "openrouter", "vercel", "bedrock"] as const;
export type AiProvider = typeof AI_PROVIDERS[number];

export const providerLabels: Record<AiProvider, string> = {
  openai: "OpenAI", anthropic: "Anthropic", google: "Google", deepseek: "DeepSeek",
  inception: "Inception", openrouter: "OpenRouter", vercel: "AI Gateway",
  bedrock: "Amazon Bedrock",
};

/**
 * Providers that answer only the tasks assigned to them: never a default, a fallback or a
 * transcriber. Bedrock carries Amazon Ergo, chosen task by task.
 */
export const ASSIGNED_ONLY_PROVIDERS: ReadonlySet<AiProvider> = new Set<AiProvider>(["bedrock"]);
