/**
 * Local bounded memory entries for Justisia. Each entry belongs to one category and has a stable
 * server-generated UUID, replacing the fragile line-index Markdown editing used with Mastra Memory.
 * Legacy Markdown parsing helpers remain for one-time migration of existing `mastra_resources` rows.
 */

export const MEMORY_CATEGORIES = [
  'working_style',
  'writing_conventions',
  'practice',
  'explicit_note',
] as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export const memoryCategoryLabels: Record<MemoryCategory, string> = {
  working_style: 'Como você prefere trabalhar',
  writing_conventions: 'Convenções de redação',
  practice: 'Atuação e áreas do direito',
  explicit_note: 'Pedidos para lembrar',
};

export type MemoryEntry = {
  id: string;
  text: string;
  category: MemoryCategory;
  version: number;
};

export type MemorySection = {
  category: MemoryCategory;
  heading: string;
  entries: MemoryEntry[];
};

/** Hard limits enforced equally for LLM tool writes and manual UI edits. */
export const MEMORY_ENTRY_MAX = 400;
export const MEMORY_MAX_ENTRIES = 40;
export const MEMORY_MAX = 4_000;

const headingPattern = /^\s{0,3}(#{1,6})\s+(.*)$/;
const bulletPattern = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/;

export function isMemoryStatement(line: string) {
  const trimmed = line.trim();
  return Boolean(trimmed) && !trimmed.startsWith('#') && !/:\s*$/.test(trimmed);
}

export const normalizeMemoryEntry = (text: string) => text.replace(/\s+/g, ' ').trim();

export function memoryEntryProblem(text: string): string | null {
  const value = normalizeMemoryEntry(text);
  if (!value) return 'Escreva a anotação.';
  if (value.length > MEMORY_ENTRY_MAX) return `Use até ${MEMORY_ENTRY_MAX} caracteres por anotação.`;
  if (value.startsWith('#')) return 'Não comece a anotação com #.';
  if (value.endsWith(':')) return 'Termine a anotação com a informação, não com dois-pontos.';
  return null;
}

export function memoryEntryCount(sections: MemorySection[]) {
  return sections.reduce((sum, section) => sum + section.entries.length, 0);
}

/** Maps a legacy Mastra working-memory heading to a structured category. */
export function categoryFromHeading(heading: string | null): MemoryCategory {
  const normalized = (heading ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (normalized.includes('redacao') || normalized.includes('convenc')) return 'writing_conventions';
  if (normalized.includes('atuacao') || normalized.includes('area') || normalized.includes('tribuna')) return 'practice';
  if (normalized.includes('lembrar') || normalized.includes('pedido')) return 'explicit_note';
  return 'working_style';
}

/** Extracts clean notes from legacy Mastra Markdown for one-time migration into `agent_memory_entry`. */
export function parseLegacyMemoryMarkdown(memory: string): Array<{ category: MemoryCategory; content: string }> {
  const entries: Array<{ category: MemoryCategory; content: string }> = [];
  const seen = new Set<string>();
  let currentCategory: MemoryCategory = 'working_style';
  let totalChars = 0;

  for (const line of memory.split('\n')) {
    const found = headingPattern.exec(line);
    if (found) {
      if (found[1].length > 1) currentCategory = categoryFromHeading(found[2].trim());
      continue;
    }
    if (!isMemoryStatement(line)) continue;
    const raw = (bulletPattern.exec(line)?.[2] ?? line).trim();
    const cleaned = normalizeMemoryEntry(raw).slice(0, MEMORY_ENTRY_MAX);
    if (!cleaned || memoryEntryProblem(cleaned)) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    if (entries.length >= MEMORY_MAX_ENTRIES || totalChars + cleaned.length > MEMORY_MAX) break;
    seen.add(key);
    totalChars += cleaned.length;
    entries.push({ category: currentCategory, content: cleaned });
  }
  return entries;
}
