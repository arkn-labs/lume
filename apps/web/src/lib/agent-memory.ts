import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { database, withTransaction, type Transaction } from './database';
import type { Owner } from './ai-store';
import { CapabilityError } from './capabilities/errors';
import {
  MEMORY_CATEGORIES,
  MEMORY_MAX,
  MEMORY_MAX_ENTRIES,
  memoryCategoryLabels,
  memoryEntryCount,
  memoryEntryProblem,
  normalizeMemoryEntry,
  parseLegacyMemoryMarkdown,
  type MemoryCategory,
  type MemorySection,
} from './agent-memory-entries';
import { forgetHoncho, forgetHonchoConversation } from './honcho-memory';

/**
 * Local, structured, bounded working memory per person and office.
 *
 * Replaces Mastra's built-in WorkingMemory processor (which injected an English prompt encouraging
 * noisy writes on every turn) and removes Honcho from the hot path (zero external RTT per turn).
 * One memory per person per office (`office_id`, `user_id`), automatically purged on office deletion.
 */
export const memoryResource = (owner: Owner) => `${owner.officeId}:${owner.userId}`;

/** Legacy starting outline used to detect untouched Mastra rows during one-time migration. */
const LEGACY_TEMPLATE = `# Memória da Justisia
## Como a pessoa prefere trabalhar
- Tom, tamanho e formato das respostas:
- Convenções de redação (tratamento, citação, estrutura de peças):
## Atuação
- Papel no escritório e áreas do direito:
- Tribunais, comarcas e órgãos frequentes:
## Pedidos para lembrar
- Informações que a pessoa pediu explicitamente para lembrar:
`;

export type MemorySource = 'agent' | 'person' | 'onboarding';
export type MemoryAuthor = 'lume' | 'person';

export type StoredMemoryEntry = {
  id: string;
  category: MemoryCategory;
  content: string;
  source: MemorySource;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type WorkingMemoryView = {
  /** Hash of the current memory set; used for optimistic concurrency on UI mutations. */
  version: string;
  createdAt: string | null;
  updatedAt: string | null;
  lastChangeBy: MemoryAuthor | null;
  sections: MemorySection[];
  entryCount: number;
  totalChars: number;
  maxChars: number;
  maxEntries: number;
};

/** Concise pt-BR framing for the local memory tools; sits in Layer 2 (office/user stable prefix). */
export const memoryInstructions = `Sua memória acompanha esta pessoa entre as conversas deste escritório. Considere as preferências, correções e convenções abaixo ao responder e redigir.
Use k5_memory_upsert para registrar ou atualizar uma nota curta e objetiva apenas quando aprender uma preferência durável da pessoa (estilo de resposta, convenções de redação, área de atuação, tribunal frequente ou pedido explícito para lembrar). Use k5_memory_delete se uma preferência mudar ou deixar de valer. Prefira atualizar o id existente em vez de duplicar notas.
Nunca guarde na memória (a menos que a pessoa peça expressamente para lembrar):
- dados de casos, documentos ou terceiros (partes, clientes, outros advogados, OABs de terceiros, números de processo);
- limitações momentâneas de ferramentas, fontes ou permissões;
- resumo do que foi pedido ou encontrado numa conversa específica.
k5_memory_get consulta a memória completa e k5_memory_clear permite apagá-la.`;

type EntryRow = {
  id: string;
  category: MemoryCategory;
  content: string;
  source: MemorySource;
  version: number;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const toIso = (value: Date | string) => new Date(value).toISOString();

function mapRow(row: EntryRow): StoredMemoryEntry {
  return {
    id: row.id,
    category: row.category,
    content: row.content,
    source: row.source,
    version: Number(row.version),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

const categoryRank = (category: MemoryCategory) => MEMORY_CATEGORIES.indexOf(category);

function sortEntries(entries: StoredMemoryEntry[]) {
  return [...entries].sort((a, b) => {
    const rank = categoryRank(a.category) - categoryRank(b.category);
    if (rank !== 0) return rank;
    const created = a.createdAt.localeCompare(b.createdAt);
    return created !== 0 ? created : a.id.localeCompare(b.id);
  });
}

function versionOf(entries: StoredMemoryEntry[]) {
  const payload = entries.map(entry => `${entry.id}:${entry.version}:${entry.category}:${entry.content}`).join('\n');
  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}

/**
 * One-time lazy migration from legacy `mastra_resources."workingMemory"` into `agent_memory_entry`.
 * Marks the legacy row migrated inside the same transaction so deleted notes are never resurrected.
 */
async function migrateLegacyMastraMemory(owner: Owner, db: Transaction = database): Promise<void> {
  const resourceId = memoryResource(owner);
  const legacy = await db.prepare(
    `SELECT "workingMemory" AS memory, COALESCE(metadata->>'migratedToLocal', 'false') AS migrated
     FROM mastra_resources WHERE id = ?`,
  ).get<{ memory: string | null; migrated: string }>(resourceId);
  if (!legacy || legacy.migrated === 'true') return;

  const raw = legacy.memory?.trim() ?? '';
  const parsed = raw && raw !== LEGACY_TEMPLATE.trim() ? parseLegacyMemoryMarkdown(raw) : [];

  const runMigration = async (tx: Transaction) => {
    const locked = await tx.prepare(
      `SELECT "workingMemory" AS memory, COALESCE(metadata->>'migratedToLocal', 'false') AS migrated
       FROM mastra_resources WHERE id = ? FOR UPDATE`,
    ).get<{ memory: string | null; migrated: string }>(resourceId);
    if (!locked || locked.migrated === 'true') return;

    const existing = await tx.prepare(
      'SELECT content FROM agent_memory_entry WHERE office_id = ? AND user_id = ?',
    ).all<{ content: string }>(owner.officeId, owner.userId);
    const known = new Set(existing.map(row => row.content.toLowerCase()));
    let count = existing.length;
    let totalChars = existing.reduce((sum, row) => sum + row.content.length, 0);

    for (const item of parsed) {
      if (known.has(item.content.toLowerCase())) continue;
      if (count >= MEMORY_MAX_ENTRIES || totalChars + item.content.length > MEMORY_MAX) break;
      await tx.prepare(
        `INSERT INTO agent_memory_entry(id, office_id, user_id, category, content, source)
         VALUES(?, ?, ?, ?, ?, 'agent')`,
      ).run(randomUUID(), owner.officeId, owner.userId, item.category, item.content);
      known.add(item.content.toLowerCase());
      count += 1;
      totalChars += item.content.length;
    }

    await tx.prepare(
      `UPDATE mastra_resources
       SET metadata = (CASE WHEN jsonb_typeof(metadata) = 'object' THEN metadata ELSE '{}'::jsonb END)
         || jsonb_build_object('migratedToLocal', true)
       WHERE id = ?`,
    ).run(resourceId);
  };

  if (db === database) await withTransaction(runMigration);
  else await runMigration(db);
}

export async function listMemoryEntries(owner: Owner, db: Transaction = database): Promise<StoredMemoryEntry[]> {
  await migrateLegacyMastraMemory(owner, db);
  const rows = await db.prepare(
    `SELECT id, category, content, source, version, created_at AS "createdAt", updated_at AS "updatedAt"
     FROM agent_memory_entry
     WHERE office_id = ? AND user_id = ?
     ORDER BY created_at ASC, id ASC`,
  ).all<EntryRow>(owner.officeId, owner.userId);
  return sortEntries(rows.map(mapRow));
}

export function formatMemoryMarkdown(entries: StoredMemoryEntry[]): string {
  if (!entries.length) return '';
  const blocks: string[] = [];
  for (const category of MEMORY_CATEGORIES) {
    const items = entries.filter(entry => entry.category === category);
    if (!items.length) continue;
    blocks.push(`## ${memoryCategoryLabels[category]}\n${items.map(entry => `- ${entry.content}`).join('\n')}`);
  }
  return blocks.length ? `# Memória da Justisia\n${blocks.join('\n')}` : '';
}

/** Deterministic prompt block injected in Layer 2 (cache-stable) and in drafting/email prompts. */
export async function memoryPrompt(owner: Owner, options: { includeIds?: boolean } = {}): Promise<string> {
  const entries = await listMemoryEntries(owner);
  if (!entries.length) return '';
  const includeIds = options.includeIds ?? true;
  const sections: string[] = [];
  for (const category of MEMORY_CATEGORIES) {
    const items = entries.filter(entry => entry.category === category);
    if (!items.length) continue;
    const lines = items.map(entry => includeIds ? `- [${entry.id}] ${entry.content}` : `- ${entry.content}`);
    sections.push(`### ${memoryCategoryLabels[category]}\n${lines.join('\n')}`);
  }
  return `<memoria_da_pessoa>\n${sections.join('\n')}\n</memoria_da_pessoa>`;
}

export async function readMemory(owner: Owner): Promise<{ memory: string; updatedAt: string | null }> {
  const entries = await listMemoryEntries(owner);
  const latest = entries.reduce<string | null>((max, entry) => (!max || entry.updatedAt > max ? entry.updatedAt : max), null);
  return { memory: formatMemoryMarkdown(entries), updatedAt: latest };
}

/** Returns the local working memory (`inferred` kept empty for API contract compatibility). */
export async function describeMemory(owner: Owner): Promise<{ memory: string; updatedAt: string | null; inferred: string[] }> {
  const memory = await readMemory(owner);
  return { ...memory, inferred: [] };
}

export async function upsertMemoryEntry(
  owner: Owner,
  input: { id?: string; category: MemoryCategory; content: string; source?: MemorySource },
): Promise<{ entry: StoredMemoryEntry; totalEntries: number; remainingChars: number }> {
  const normalized = normalizeMemoryEntry(input.content);
  const problem = memoryEntryProblem(normalized);
  if (problem) throw new CapabilityError('INVALID', problem);
  const source: MemorySource = input.source ?? 'agent';

  return withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
      .get(`memory:${owner.officeId}:${owner.userId}`);
    const existing = await listMemoryEntries(owner, tx);

    const byId = input.id ? existing.find(item => item.id === input.id) : undefined;
    if (input.id && !byId) {
      throw new CapabilityError('NOT_FOUND', 'Anotação de memória não encontrada. Consulte k5_memory_get antes de atualizar.');
    }

    const duplicate = !byId
      ? existing.find(item => item.content.toLowerCase() === normalized.toLowerCase())
      : undefined;
    const target = byId ?? duplicate;

    const others = target ? existing.filter(item => item.id !== target.id) : existing;
    const nextChars = others.reduce((sum, item) => sum + item.content.length, 0) + normalized.length;
    if (!target && others.length >= MEMORY_MAX_ENTRIES) {
      throw new CapabilityError(
        'INVALID',
        `A memória atingiu o limite de ${MEMORY_MAX_ENTRIES} anotações. Atualize ou remova uma nota antiga antes de criar outra.`,
      );
    }
    if (nextChars > MEMORY_MAX) {
      throw new CapabilityError(
        'INVALID',
        `A memória atingiu o limite de ${MEMORY_MAX.toLocaleString('pt-BR')} caracteres. Encurte, atualize ou remova uma nota antiga.`,
      );
    }

    let savedId: string;
    if (target) {
      savedId = target.id;
      await tx.prepare(
        `UPDATE agent_memory_entry
         SET category = ?, content = ?, source = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND office_id = ? AND user_id = ?`,
      ).run(input.category, normalized, source, target.id, owner.officeId, owner.userId);
    } else {
      savedId = randomUUID();
      await tx.prepare(
        `INSERT INTO agent_memory_entry(id, office_id, user_id, category, content, source)
         VALUES(?, ?, ?, ?, ?, ?)`,
      ).run(savedId, owner.officeId, owner.userId, input.category, normalized, source);
    }

    const updated = await listMemoryEntries(owner, tx);
    const entry = updated.find(item => item.id === savedId)!;
    const totalChars = updated.reduce((sum, item) => sum + item.content.length, 0);
    return { entry, totalEntries: updated.length, remainingChars: Math.max(0, MEMORY_MAX - totalChars) };
  });
}

export async function removeMemoryEntryById(owner: Owner, id: string): Promise<{ deleted: boolean; totalEntries: number }> {
  return withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
      .get(`memory:${owner.officeId}:${owner.userId}`);
    await migrateLegacyMastraMemory(owner, tx);
    const result = await tx.prepare(
      'DELETE FROM agent_memory_entry WHERE id = ? AND office_id = ? AND user_id = ?',
    ).run(id, owner.officeId, owner.userId);
    const remaining = await tx.prepare(
      'SELECT count(*) AS n FROM agent_memory_entry WHERE office_id = ? AND user_id = ?',
    ).get<{ n: string | number }>(owner.officeId, owner.userId);
    return { deleted: result.changes > 0, totalEntries: Number(remaining?.n ?? 0) };
  });
}

/** Clears local memory entries, any legacy Mastra row, and queues cleanup of legacy Honcho workspaces. */
export async function clearMemory(owner: Owner) {
  const result = await withTransaction(async tx => {
    const removedLocal = await tx.prepare(
      'DELETE FROM agent_memory_entry WHERE office_id = ? AND user_id = ?',
    ).run(owner.officeId, owner.userId);
    const removedLegacy = await tx.prepare(
      'DELETE FROM mastra_resources WHERE id = ?',
    ).run(memoryResource(owner));
    await tx.prepare(
      "DELETE FROM usage_evaluation_example WHERE office_id = ? AND user_id = ? AND kind = 'memory'",
    ).run(owner.officeId, owner.userId);
    return removedLocal.changes + removedLegacy.changes;
  });
  await forgetHoncho(owner);
  return { cleared: result > 0 };
}

/** A deleted conversation cleans up any legacy Mastra/Honcho thread references. */
export async function forgetThread(owner: Owner, conversationId: string) {
  await database.prepare('DELETE FROM mastra_threads WHERE id = ? AND "resourceId" = ?')
    .run(conversationId, memoryResource(owner));
  await forgetHonchoConversation(owner, conversationId);
}

/** Structured view for Perfil -> Memória da Justisia. */
export async function workingMemoryView(owner: Owner): Promise<WorkingMemoryView> {
  const entries = await listMemoryEntries(owner);
  const sections: MemorySection[] = [];
  for (const category of MEMORY_CATEGORIES) {
    const items = entries.filter(entry => entry.category === category);
    if (!items.length) continue;
    sections.push({
      category,
      heading: memoryCategoryLabels[category],
      entries: items.map(entry => ({
        id: entry.id,
        text: entry.content,
        category: entry.category,
        version: entry.version,
      })),
    });
  }
  const latest = entries.reduce<StoredMemoryEntry | null>(
    (acc, entry) => (!acc || entry.updatedAt > acc.updatedAt ? entry : acc),
    null,
  );
  const earliest = entries.reduce<string | null>(
    (acc, entry) => (!acc || entry.createdAt < acc ? entry.createdAt : acc),
    null,
  );
  const totalChars = entries.reduce((sum, entry) => sum + entry.content.length, 0);
  return {
    version: versionOf(entries),
    createdAt: earliest,
    updatedAt: latest?.updatedAt ?? null,
    lastChangeBy: latest ? (latest.source === 'person' || latest.source === 'onboarding' ? 'person' : 'lume') : null,
    sections,
    entryCount: memoryEntryCount(sections),
    totalChars,
    maxChars: MEMORY_MAX,
    maxEntries: MEMORY_MAX_ENTRIES,
  };
}

/** Manual edit from Perfil -> Memória da Justisia, guarded by optimistic concurrency on the memory snapshot. */
export async function editMemoryEntry(owner: Owner, input: { version: string; id: string; text: string }): Promise<WorkingMemoryView> {
  const normalized = normalizeMemoryEntry(input.text);
  const problem = memoryEntryProblem(normalized);
  if (problem) throw new CapabilityError('INVALID', problem);

  await withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
      .get(`memory:${owner.officeId}:${owner.userId}`);
    const entries = await listMemoryEntries(owner, tx);
    if (!entries.length) throw new CapabilityError('NOT_FOUND', 'A Justisia não tem anotações para alterar.');
    if (versionOf(entries) !== input.version) {
      throw new CapabilityError('CONFLICT', 'A memória mudou desde que você abriu a página. Atualize e tente de novo.');
    }
    const target = entries.find(entry => entry.id === input.id);
    if (!target) throw new CapabilityError('NOT_FOUND', 'Esta anotação não existe mais. Atualize a página.');

    const nextChars = entries.reduce((sum, entry) => sum + (entry.id === target.id ? normalized.length : entry.content.length), 0);
    if (nextChars > MEMORY_MAX) {
      throw new CapabilityError('INVALID', `A memória pode ter até ${MEMORY_MAX.toLocaleString('pt-BR')} caracteres.`);
    }

    await tx.prepare(
      `UPDATE agent_memory_entry
       SET content = ?, source = 'person', version = version + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND office_id = ? AND user_id = ?`,
    ).run(normalized, target.id, owner.officeId, owner.userId);
  });

  return workingMemoryView(owner);
}

/** Manual deletion from Perfil -> Memória da Justisia, guarded by optimistic concurrency on the memory snapshot. */
export async function deleteMemoryEntry(owner: Owner, input: { version: string; id: string }): Promise<WorkingMemoryView> {
  await withTransaction(async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))')
      .get(`memory:${owner.officeId}:${owner.userId}`);
    const entries = await listMemoryEntries(owner, tx);
    if (!entries.length) throw new CapabilityError('NOT_FOUND', 'A Justisia não tem anotações para apagar.');
    if (versionOf(entries) !== input.version) {
      throw new CapabilityError('CONFLICT', 'A memória mudou desde que você abriu a página. Atualize e tente de novo.');
    }
    const result = await tx.prepare(
      'DELETE FROM agent_memory_entry WHERE id = ? AND office_id = ? AND user_id = ?',
    ).run(input.id, owner.officeId, owner.userId);
    if (!result.changes) throw new CapabilityError('NOT_FOUND', 'Esta anotação não existe mais. Atualize a página.');
  });

  return workingMemoryView(owner);
}
