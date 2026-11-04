import type { ChatMention } from '@k5/contracts/chat-mention-contract';

/**
 * A person's message reads as they typed it: each "@Nome" of a mention stays in the text, marked, and
 * opens what it names. Only a mention whose "@Nome" is not in the text still needs a chip of its own.
 */
export type MentionSegment = { text: string; mention?: ChatMention };

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function splitMentions(text: string, mentions: ChatMention[]): MentionSegment[] {
  // Longest first, so "@Ana Souza" wins over "@Ana" when both are mentioned.
  const named = mentions.filter(item => item.label).sort((a, b) => b.label.length - a.label.length);
  if (!named.length || !text) return [{ text }];
  const pattern = new RegExp(named.map(item => escape(`@${item.label}`)).join('|'), 'g');
  const segments: MentionSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) segments.push({ text: text.slice(last, match.index) });
    segments.push({ text: match[0], mention: named.find(item => `@${item.label}` === match[0]) });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments;
}

/** The mentions the text does not name, which still show as chips. */
export function mentionsOutsideText(text: string, mentions: ChatMention[]): ChatMention[] {
  return mentions.filter(item => !text.includes(`@${item.label}`));
}
