import type { InputProcessor, ProcessLLMRequestArgs } from '@mastra/core/processors';
import { SELECT_MODULES, selectModulesInput, type ModuleToolSelection } from './selection';

/**
 * Claude models that take `tool_addition` and `tool_removal` in a mid-conversation system message.
 * They are also the ones that refuse a replayed thinking block once `tools` changed, so they get
 * the whole tool set on every step and see the selected modules through these blocks. Sonnet 5
 * has no mid-conversation system messages.
 */
export function anthropicToolChanges(modelId: string) {
  const match = /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d))?(?!\d)/.exec(modelId);
  if (!match) return false;
  const [, family, major, minor] = match;
  const version = Number(major) + Number(minor ?? 0) / 10;
  if (family === 'fable' || family === 'mythos') return version >= 5;
  if (family === 'opus') return version >= 4.8;
  return version >= 5.5;
}

/** Tools outside the first step's set stay declared but withheld until a `tool_addition` offers them. */
export function deferLoading(tools: Record<string, unknown>, offered: readonly string[]) {
  for (const [name, tool] of Object.entries(tools)) {
    if (offered.includes(name) || !tool || typeof tool !== 'object' || ('type' in tool && (tool.type === 'provider' || tool.type === 'provider-defined'))) continue;
    const options = (tool as { providerOptions?: Record<string, Record<string, unknown>> }).providerOptions ?? {};
    (tool as { providerOptions?: unknown }).providerOptions = { ...options, anthropic: { ...options.anthropic, deferLoading: true } };
  }
  return tools;
}

type Part = { type: string; toolCallId?: string; toolName?: string; input?: unknown; output?: { type?: string } };
type Message = { role: string; content: unknown; providerOptions?: Record<string, Record<string, unknown>> };
type ToolChange = { type: 'tool_addition' | 'tool_removal'; toolName: string };

const parts = (message: Message): Part[] => Array.isArray(message.content) ? message.content as Part[] : [];
const failed = (output: Part['output']) => !output || output.type?.startsWith('error') || output.type === 'execution-denied';

/**
 * The prompt with each module selection made visible: after the results of a step that selected
 * modules, a system message adds the new tools and removes the old, right before the next
 * assistant turn (or at the end, before the step about to run). It is derived from the prompt
 * alone, so every later step rebuilds the same messages in the same places: the conversation
 * stays append-only and its thinking blocks stay valid.
 */
export function withToolChanges<T extends Message>(prompt: readonly T[], selection: Pick<ModuleToolSelection, 'activeFor'>): T[] {
  // What the model has been offered so far, and what the latest selection offers next.
  let visible = new Set(selection.activeFor([]));
  let offered = visible;
  const requested = new Map<string, string[]>();
  const result: T[] = [];
  const flush = () => {
    const changes: ToolChange[] = [
      ...[...visible].filter(name => !offered.has(name)).map(toolName => ({ type: 'tool_removal' as const, toolName })),
      ...[...offered].filter(name => !visible.has(name)).map(toolName => ({ type: 'tool_addition' as const, toolName })),
    ];
    if (changes.length) result.push({ role: 'system', content: '', providerOptions: { anthropic: { toolChanges: changes } } } as unknown as T);
    visible = offered;
  };
  for (const message of prompt) {
    if (message.role === 'assistant') flush();
    result.push(message);
    for (const part of parts(message)) {
      if (part.type === 'tool-call' && part.toolName === SELECT_MODULES && part.toolCallId) {
        const input = selectModulesInput.safeParse(typeof part.input === 'string' ? safeJson(part.input) : part.input);
        if (input.success) requested.set(part.toolCallId, input.data.modules);
      }
      const modules = part.type === 'tool-result' && part.toolCallId && !failed(part.output) ? requested.get(part.toolCallId) : undefined;
      if (modules) offered = new Set(selection.activeFor(modules));
    }
  }
  flush();
  return result;
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

/** Applies withToolChanges to every request a turn sends to a Claude model that supports it. */
export function toolChangesProcessor(selection: Pick<ModuleToolSelection, 'activeFor'>): InputProcessor {
  return {
    id: 'k5-tool-changes',
    name: 'Mid-conversation tool changes',
    processLLMRequest: ({ prompt, model }: ProcessLLMRequestArgs) => {
      if (typeof model === 'object' && model && 'provider' in model && typeof model.provider === 'string' && !model.provider.startsWith('anthropic')) return undefined;
      return { prompt: withToolChanges(prompt as unknown as Message[], selection) as unknown as typeof prompt };
    },
  };
}
