import screens from './screens.json';
import type { PlaybookScreen } from './screen-contract';

/** A playbook's page. Static and free of office data; the model never reads it. */
export function playbookScreen(id: string): PlaybookScreen | undefined {
  return Object.hasOwn(screens, id) ? (screens as unknown as Record<string, PlaybookScreen>)[id] : undefined;
}

export type MarkTone = 'success' | 'warning' | 'muted';
export type TextPart = { text: string; mark?: never } | { text: string; mark: MarkTone };

/** A criterion's text with its verification marks apart, for the page to show them in color. */
export function splitMarks(value: string): TextPart[] {
  // A sentence's period stays with the sentence, not after the colored mark.
  return value.replace(/\s*(\[[^\]]+\])\./g, '.$1').split(/\s*(\[(?:conferido [a-z]{3}\/\d{4}|consolidado|verificar(?:-dispositivo)?)\])/).filter(Boolean).map((part): TextPart => {
    if (part.startsWith('[conferido ')) return { text: part.slice(1, -1), mark: 'success' };
    if (part === '[consolidado]') return { text: 'estável', mark: 'muted' };
    if (part === '[verificar]' || part === '[verificar-dispositivo]') return { text: 'a verificar', mark: 'warning' };
    return { text: part };
  });
}
