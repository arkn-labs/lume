/**
 * The arithmetic of usage, with no I/O: what a model call cost in dollars at the provider's list
 * price, in micro-USD (millionths of a dollar), and what extra usage costs in reais.
 */

export const MICRO = 1_000_000;

export type UsageSettings = {
  margin: number; taxRate: number; feeRate: number; usdBrl: number;
  planUsageMicro: number; initialUsageMicro: number; ocrPageMicro: number;
};

export type ModelPrice = {
  inputUsdMtok: number; cachedInputUsdMtok: number; cacheWriteUsdMtok: number; outputUsdMtok: number;
  webSearchUsdCall: number; longContextTokens: number | null; longInputMultiplier: number; longOutputMultiplier: number;
};

/** One model call. `inputTokens` counts every input token, cached and written ones included. */
export type CallUsage = { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number };

const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/**
 * Reads the usage a provider reported, in either shape the SDKs hand back: Mastra's flat fields or
 * the AI SDK's token details. Reasoning is already inside the output tokens; it is kept apart only
 * to be recorded.
 */
export function callUsage(usage: unknown): CallUsage {
  const u = (usage ?? {}) as Record<string, unknown> & {
    inputTokenDetails?: { cacheReadTokens?: unknown; cacheWriteTokens?: unknown };
    outputTokenDetails?: { reasoningTokens?: unknown };
  };
  return {
    inputTokens: count(u.inputTokens),
    outputTokens: count(u.outputTokens),
    cachedInputTokens: count(u.cachedInputTokens ?? u.inputTokenDetails?.cacheReadTokens),
    cacheWriteTokens: count(u.cacheCreationInputTokens ?? u.inputTokenDetails?.cacheWriteTokens),
    reasoningTokens: count(u.reasoningTokens ?? u.outputTokenDetails?.reasoningTokens),
  };
}

/** Adds calls together, for what is recorded about a turn of several steps. */
export function totalUsage(calls: CallUsage[]): CallUsage {
  const sum = (key: keyof CallUsage) => calls.reduce((total, call) => total + count(call[key]), 0);
  return { inputTokens: sum('inputTokens'), outputTokens: sum('outputTokens'), cachedInputTokens: sum('cachedInputTokens'),
    cacheWriteTokens: sum('cacheWriteTokens'), reasoningTokens: sum('reasoningTokens') };
}

/**
 * What the provider charges for these calls. The long-context rate applies per call, as providers
 * bill it, so a long agent turn is priced step by step rather than by its sum.
 */
export function usageCostUsd(price: ModelPrice, calls: CallUsage[], webSearchCalls = 0): number {
  let usd = count(webSearchCalls) * price.webSearchUsdCall;
  for (const call of calls) {
    const input = count(call.inputTokens), cached = count(call.cachedInputTokens), written = count(call.cacheWriteTokens);
    const long = price.longContextTokens !== null && input > price.longContextTokens;
    const inputRate = long ? price.longInputMultiplier : 1, outputRate = long ? price.longOutputMultiplier : 1;
    const fresh = Math.max(0, input - cached - written);
    usd += (fresh * price.inputUsdMtok + cached * price.cachedInputUsdMtok + written * price.cacheWriteUsdMtok) * inputRate / 1e6;
    usd += count(call.outputTokens) * price.outputUsdMtok * outputRate / 1e6;
  }
  return usd;
}

/**
 * Micro-USD for a dollar cost, rounded up so a call is never counted below what it cost. The
 * product is first rounded to a millionth of a micro-USD: 0,41 × 1.000.000 is 410000.00000000006
 * in floating point, and must count 410.000, not 410.001.
 */
export function microForUsd(usd: number): number {
  return usd > 0 ? Math.ceil(Math.round(usd * MICRO * MICRO) / MICRO) : 0;
}

/** Dollars for platform administrators, the only people who see what usage costs. */
export function formatUsd(micro: number): string {
  const usd = micro / MICRO;
  return usd.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: Math.abs(usd) < 1 ? 4 : 2 });
}

/** Extra usage sold on the Plano page, as a share of the plan's monthly limit. */
export const EXTRA_USAGE_PERCENTS = [25, 50, 100] as const;
export type ExtraUsagePercent = (typeof EXTRA_USAGE_PERCENTS)[number];
export const isExtraUsagePercent = (value: unknown): value is ExtraUsagePercent => EXTRA_USAGE_PERCENTS.includes(value as ExtraUsagePercent);

/** The usage a package adds, in micro-USD. */
export function extraUsageMicro(percent: ExtraUsagePercent, settings: Pick<UsageSettings, 'planUsageMicro'>): number {
  return Math.round(settings.planUsageMicro * percent / 100);
}

/** What a package costs in centavos: its provider cost in reais, grossed up by margin, taxes and the payment fee. */
export function extraUsagePriceCents(micro: number, settings: UsageSettings): number {
  return Math.ceil(micro / MICRO * settings.usdBrl / (1 - settings.margin - settings.taxRate - settings.feeRate) * 100);
}
