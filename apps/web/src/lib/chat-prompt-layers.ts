import type { SystemMessage } from '@mastra/core/llm';

export type ChatSystemLayersInput = {
  /** Layer 1: globally identical across offices and turns (highest cache hit rate). */
  staticGlobal: readonly (string | null | undefined)[];
  /** Layer 2: stable per office/person across turns (rules, identity, knowledge, local memory). */
  officeStable: readonly (string | null | undefined)[];
  /** Layer 3: changes per turn or minute (clock, active tab, selected files, mentions, focus). */
  turnDynamic: readonly (string | null | undefined)[];
  /** Enables Anthropic ephemeral cache breakpoints at the end of Layer 1 and Layer 2. */
  anthropicCache?: boolean;
};

const joinLayer = (parts: readonly (string | null | undefined)[]) =>
  parts.map(part => part?.trim() ?? '').filter(Boolean).join('\n\n');

const cacheOptions = { anthropic: { cacheControl: { type: 'ephemeral' as const } } };

/**
 * Builds an ordered list of system messages designed for prompt caching across providers:
 * 1. `staticGlobal` (immutable across offices and turns) -> Anthropic cache breakpoint 1
 * 2. `officeStable` (stable across turns of the office/person) -> Anthropic cache breakpoint 2
 * 3. `turnDynamic` (clock, active canvas, selection, mentions) -> uncached trailing block
 *
 * Putting `clockContext` and UI state strictly in Layer 3 guarantees that minute changes, tab
 * switches, or text selections never invalidate the cached prefix of Layers 1 and 2 on Anthropic
 * (explicit breakpoints) or OpenAI/DeepSeek/Google (automatic prefix caching).
 */
export function buildChatSystemPrompt(input: ChatSystemLayersInput): SystemMessage {
  const messages: Array<{ role: 'system'; content: string; providerOptions?: typeof cacheOptions }> = [];
  const layer1 = joinLayer(input.staticGlobal);
  const layer2 = joinLayer(input.officeStable);
  const layer3 = joinLayer(input.turnDynamic);

  if (layer1) {
    messages.push({
      role: 'system',
      content: layer1,
      ...(input.anthropicCache ? { providerOptions: cacheOptions } : {}),
    });
  }
  if (layer2) {
    messages.push({
      role: 'system',
      content: layer2,
      ...(input.anthropicCache ? { providerOptions: cacheOptions } : {}),
    });
  }
  if (layer3) {
    messages.push({ role: 'system', content: layer3 });
  }

  return messages as SystemMessage;
}
