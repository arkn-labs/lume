import type { UIMessage } from 'ai';
import { AccessibilityInfo, Platform } from 'react-native';

/** Up to this many characters, the screen reader says the whole answer. */
const FULL_ANSWER_CHARS = 300;
/** A longer answer is announced by its start, cut near this length. */
const ANSWER_START_CHARS = 200;

/** The answer as speech: no Markdown marks, no source markers, one line. */
function spokenAnswer(message: UIMessage) {
  return message.parts
    .flatMap(part => (part.type === 'text' && part.text ? [part.text] : []))
    .join('\n')
    .replace(/\uE200[^\uE201]*(?:\uE201|$)/g, '')
    .replace(/```[^\n]*\n?/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/gm, '')
    .replace(/[*_~`|]+/g, ' ')
    // A heading or list item ends at its line: a pause keeps it apart from what follows.
    .replace(/([^\s.!?:;,])[ \t]*\n\s*/g, '$1. ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first sentences of a long answer, cut at a word, so the reader does not hold the person for minutes. */
function answerStart(text: string) {
  const head = text.slice(0, ANSWER_START_CHARS);
  const sentence = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '), head.lastIndexOf(': '));
  if (sentence >= ANSWER_START_CHARS / 3) return head.slice(0, sentence + 1);
  const word = head.lastIndexOf(' ');
  return `${word > 0 ? head.slice(0, word) : head}…`;
}

/** What the screen reader says when an answer arrives, or '' when there is no text to say. */
export function replyAnnouncement(message: UIMessage) {
  const text = spokenAnswer(message);
  if (!text) return '';
  if (text.length <= FULL_ANSWER_CHARS) return `Resposta do Lume: ${text}`;
  return `Resposta do Lume chegou. Começa assim: ${answerStart(text)} A resposta completa está na conversa.`;
}

/**
 * Says the Lume's answer once it has fully arrived, only while TalkBack or VoiceOver is on. The stream itself is
 * not a live region, so the reader does not read each piece as it comes. Each answer is announced once, even when
 * a dropped stream is resumed.
 */
export function createReplyAnnouncer() {
  const announced = new Set<string>();
  return async (message: UIMessage) => {
    if (message.role !== 'assistant' || announced.has(message.id)) return;
    const spoken = replyAnnouncement(message);
    if (!spoken) return;
    announced.add(message.id);
    const readerOn = await AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
    if (!readerOn) return;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true });
    else AccessibilityInfo.announceForAccessibility(spoken);
  };
}
