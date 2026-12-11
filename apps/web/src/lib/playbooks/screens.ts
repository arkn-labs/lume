import screens from './screens.json';
import type { PlaybookScreen } from './screen-contract';

/** A playbook's page. Static and free of office data; the model never reads it. */
export function playbookScreen(id: string): PlaybookScreen | undefined {
  return Object.hasOwn(screens, id) ? (screens as unknown as Record<string, PlaybookScreen>)[id] : undefined;
}

export { splitMarks, type MarkTone, type TextPart } from '@/lib/citations/marks';
