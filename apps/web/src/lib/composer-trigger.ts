import { mentionKey, type ChatMention } from '@k5/contracts/chat-mention-contract';
import { CHAT_WORKFLOWS, type ChatWorkflow } from './chat-workflows';

export type ComposerTriggerKind = 'mention' | 'command' | 'workflow';
export type ComposerTrigger = { kind: ComposerTriggerKind; query: string; rangeStart: number; rangeEnd: number };

const WHITESPACE = new Set([' ', '\n', '\t', '\r']);
const TOKEN_END_PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?', ')']);
const CURRENCY_QUERY = /^\.?[0-9][0-9,._]*(?:[kKmMbB]|[eE][0-9]+)?[.,;:!?)]*$/;

export const TRIGGER_SIGILS: Record<ComposerTriggerKind, string> = { mention: '@', command: '/', workflow: '$' };

export function detectComposerTrigger(text: string, caret: number): ComposerTrigger | null {
  const pos = Math.max(0, Math.min(caret, text.length));
  let tokenStart = pos;
  while (tokenStart > 0 && !WHITESPACE.has(text[tokenStart - 1]!)) tokenStart -= 1;
  const token = text.slice(tokenStart, pos);
  if (!token) return null;
  const sigil = token[0]!;
  const query = token.slice(1);
  if (sigil === '/') {
    let wordEnd = pos;
    while (wordEnd < text.length && !WHITESPACE.has(text[wordEnd]!)) wordEnd += 1;
    if (text.slice(tokenStart, wordEnd).indexOf('/', 1) >= 0) return null;
    return { kind: 'command', query, rangeStart: tokenStart, rangeEnd: pos };
  }
  if (sigil === '$') {
    if (CURRENCY_QUERY.test(query)) return null;
    return { kind: 'workflow', query, rangeStart: tokenStart, rangeEnd: pos };
  }
  if (sigil === '@') {
    if (query.includes('@')) return null;
    return { kind: 'mention', query, rangeStart: tokenStart, rangeEnd: pos };
  }
  return null;
}

export function replaceTextRange(text: string, start: number, end: number, replacement: string): { text: string; caret: number } {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  return { text: `${text.slice(0, from)}${replacement}${text.slice(to)}`, caret: from + replacement.length };
}

export function extendRangeForTrailingSpace(text: string, end: number, replacement: string): number {
  return replacement.endsWith(' ') && text[end] === ' ' ? end + 1 : end;
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export function scoreMatch(value: string, query: string): number | null {
  const target = normalize(value).trim();
  const needle = normalize(query).trim();
  if (!needle) return 0;
  if (!target) return null;
  if (target === needle) return 0;
  if (target.startsWith(needle)) return 2;
  const words = target.split(/[^a-z0-9]+/).filter(Boolean);
  if (words.some((word) => word.startsWith(needle))) return 4;
  if (target.includes(needle)) return 6;
  let index = 0;
  for (const char of target) if (char === needle[index]) index += 1;
  return index === needle.length ? 100 : null;
}

export function rankItems<T>(
  items: readonly T[],
  query: string,
  fields: { label: (item: T) => string; description?: (item: T) => string | undefined | null },
): T[] {
  if (!query.trim()) return [...items];
  const scored: Array<{ item: T; score: number; index: number }> = [];
  items.forEach((item, index) => {
    const labelScore = scoreMatch(fields.label(item), query);
    const description = fields.description?.(item);
    const rawDescriptionScore = description ? scoreMatch(description, query) : null;
    const descriptionScore = rawDescriptionScore === null || rawDescriptionScore === undefined ? null : rawDescriptionScore + 20;
    const best = Math.min(labelScore ?? Number.POSITIVE_INFINITY, descriptionScore ?? Number.POSITIVE_INFINITY);
    if (Number.isFinite(best)) scored.push({ item, score: best, index });
  });
  return scored.sort((a, b) => a.score - b.score || a.index - b.index).map((entry) => entry.item);
}

function tokenOccurrences(text: string, token: string): number[] {
  const found: number[] = [];
  let from = 0;
  for (;;) {
    const index = text.indexOf(token, from);
    if (index < 0) return found;
    const before = index === 0 ? undefined : text[index - 1];
    const afterIndex = index + token.length;
    const after = afterIndex >= text.length ? undefined : text[afterIndex];
    const beforeOk = before === undefined || WHITESPACE.has(before);
    const afterOk = after === undefined || WHITESPACE.has(after) || TOKEN_END_PUNCTUATION.has(after);
    if (beforeOk && afterOk) found.push(index);
    from = index + 1;
  }
}

export function mentionsInText(text: string, registry: readonly ChatMention[]): ChatMention[] {
  const seen = new Set<string>();
  const result: ChatMention[] = [];
  for (const item of registry) {
    const key = mentionKey(item);
    if (seen.has(key)) continue;
    if (tokenOccurrences(text, `@${item.label}`).length === 0) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function removeMentionFromText(text: string, label: string): string {
  const token = `@${label}`;
  const index = tokenOccurrences(text, token)[0];
  if (index === undefined) return text;
  const end = index + token.length;
  if (text[end] === ' ') return `${text.slice(0, index)}${text.slice(end + 1)}`;
  if (index > 0 && text[index - 1] === ' ') return `${text.slice(0, index - 1)}${text.slice(end)}`;
  return `${text.slice(0, index)}${text.slice(end)}`;
}

export function workflowsInText(text: string): ChatWorkflow[] {
  return CHAT_WORKFLOWS.filter((workflow) => tokenOccurrences(text, `$${workflow.id}`).length > 0);
}
