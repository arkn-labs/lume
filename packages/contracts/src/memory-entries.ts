/**
 * The Lume's working memory is one Markdown text (see agent-memory.ts). The person sees it as a list
 * of notes: each line that says something is one note, grouped under the heading it sits in. These
 * helpers read that text and change one line of it, and know nothing about the database.
 *
 * A note's id is its line index in the text. It is only meaningful together with the memory's
 * version (a hash of the whole text, computed by the server), so a note edited after the text
 * changed is refused instead of landing on the wrong line.
 */

export type MemoryEntry = { id: number; text: string };
export type MemorySection = { heading: string | null; entries: MemoryEntry[] };

/** One note is one line. */
export const MEMORY_ENTRY_MAX = 600;
/** The whole text after a manual change; the Lume's own updates are not bounded here. */
export const MEMORY_MAX = 20_000;

const heading = /^\s{0,3}(#{1,6})\s+(.*)$/;
const bullet = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/;

/**
 * A line that says something. Headings and the template's empty prompts ("- Tom, tamanho e formato
 * das respostas:") carry nothing; the Honcho sync drops the same lines.
 */
export function isMemoryStatement(line: string) {
  const trimmed = line.trim();
  return Boolean(trimmed) && !trimmed.startsWith('#') && !/:\s*$/.test(trimmed);
}

export function memorySections(memory: string): MemorySection[] {
  const sections: MemorySection[] = [];
  let current: MemorySection = { heading: null, entries: [] };
  memory.split('\n').forEach((line, id) => {
    const found = heading.exec(line);
    // The first-level heading only titles the whole memory.
    if (found) {
      if (current.entries.length) sections.push(current);
      current = { heading: found[1].length === 1 ? null : found[2].trim(), entries: [] };
      return;
    }
    if (!isMemoryStatement(line)) return;
    current.entries.push({ id, text: (bullet.exec(line)?.[2] ?? line).trim() });
  });
  if (current.entries.length) sections.push(current);
  return sections;
}

export const memoryEntryCount = (sections: MemorySection[]) => sections.reduce((sum, section) => sum + section.entries.length, 0);

/** The new text of one note, or the reason it cannot be a note. Used by the form and by the server. */
export function memoryEntryProblem(text: string): string | null {
  const value = text.replace(/\s+/g, ' ').trim();
  if (!value) return 'Escreva a anotação.';
  if (value.length > MEMORY_ENTRY_MAX) return `Use até ${MEMORY_ENTRY_MAX} caracteres por anotação.`;
  if (value.startsWith('#')) return 'Não comece a anotação com #.';
  if (value.endsWith(':')) return 'Termine a anotação com a informação, não com dois-pontos.';
  return null;
}

export const normalizeMemoryEntry = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The memory with note `id` rewritten (keeping its bullet), or null when that line is not a note. */
export function replaceMemoryEntry(memory: string, id: number, text: string): string | null {
  const lines = memory.split('\n');
  const line = lines[id];
  if (line === undefined || !isMemoryStatement(line)) return null;
  lines[id] = `${bullet.exec(line)?.[1] ?? ''}${normalizeMemoryEntry(text)}`;
  return lines.join('\n');
}

/** The memory without note `id`, or null when that line is not a note. */
export function removeMemoryEntry(memory: string, id: number): string | null {
  const lines = memory.split('\n');
  const line = lines[id];
  if (line === undefined || !isMemoryStatement(line)) return null;
  lines.splice(id, 1);
  return lines.join('\n');
}

/** Who wrote the memory's current text: the Lume in a conversation, or the person on the Memória page. */
export type MemoryAuthor = 'lume' | 'person';

/** The notes the Lume keeps about the person in one office, as the Memória page shows them on the web and in the app. */
export type WorkingMemoryView = {
  /** A hash of the whole text; a manual change names the version it was made on. */
  version: string;
  createdAt: string | null;
  updatedAt: string | null;
  lastChangeBy: MemoryAuthor | null;
  sections: MemorySection[];
  entryCount: number;
};
