import 'server-only';
import { Memory } from '@mastra/memory';
import { PostgresStore } from '@mastra/pg';
import type { Pool } from 'pg';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { authStore, database, withTransaction } from './database';
import type { Owner } from './ai-store';
import { CapabilityError } from './capabilities/errors';
import { MEMORY_MAX, memoryEntryCount, memoryEntryProblem, memorySections, removeMemoryEntry, replaceMemoryEntry, type MemorySection } from './agent-memory-entries';
import { forgetHoncho, forgetHonchoConversation, honchoCard } from './honcho-memory';

/**
 * The Lume's working memory: what the person told it about themselves and how they work, carried
 * from one conversation to the next. Mastra Memory owns the prompt and the update tool; storage is
 * the office's PostgreSQL (migration 0023), reached through the request's own pool.
 *
 * One memory per person per office. The resource id carries both, so a lawyer in two offices has
 * two memories and nothing said in one office reaches the other.
 *
 * Only working memory is on. The chat already keeps and replays its own history, so message
 * history and semantic recall stay off and Mastra stores no message content.
 */
export const memoryResource = (owner: Owner) => `${owner.officeId}:${owner.userId}`;

/** Starting outline for the memory; the model can reshape it as it learns. */
const template = `# Memória da Justisia
## Como a pessoa prefere trabalhar
- Tom, tamanho e formato das respostas:
- Convenções de redação (tratamento, citação, estrutura de peças):
## Atuação
- Papel no escritório e áreas do direito:
- Tribunais, comarcas e órgãos frequentes:
## Pedidos para lembrar
- Informações que a pessoa pediu explicitamente para lembrar:
`;

/** The update tool's one field, with Mastra's own description of it (see agentMemory). */
const memoryInput = z.object({ memory: z.string().describe('The Markdown formatted working memory content to store. This MUST be a string. Never pass an object.') });

// @mastra/pg qualifies every table with its schema (public by default) instead of following the
// connection's search_path, so it is told the schema the migrations ran in.
const schemas = new WeakMap<Pool, Promise<string>>();
function schemaOf(pool: Pool) {
  let schema = schemas.get(pool);
  if (!schema) {
    schema = pool.query<{ schema: string }>('SELECT current_schema() AS schema').then(result => result.rows[0].schema);
    schemas.set(pool, schema);
    schema.catch(() => schemas.delete(pool));
  }
  return schema;
}

export async function agentMemory(onRead?: (memory: string) => Promise<void>) {
  const pool = await authStore();
  // disableInit: the tables come from the migration and the runtime role issues no DDL.
  const storage = new PostgresStore({ id: 'k5-memory', pool, schemaName: await schemaOf(pool), disableInit: true });
  // Mastra's WorkingMemory processor reads storage directly, bypassing Memory.getWorkingMemory.
  const memoryStore = await storage.getStore('memory');
  if (onRead && memoryStore) {
    const read = memoryStore.getResourceById.bind(memoryStore);
    memoryStore.getResourceById = async input => {
      const resource = await read(input);
      const value = resource?.workingMemory?.trim();
      if (value && value !== template.trim()) await onRead(value);
      return resource;
    };
  }
  const memory = new Memory({
    storage,
    options: {
      lastMessages: false,
      semanticRecall: false,
      generateTitle: false,
      workingMemory: { enabled: true, scope: 'resource', template },
    },
  });
  // Mastra validates the update tool's JSON schema with Ajv, which compiles its validator with
  // `new Function`; workerd forbids code generation from strings, so every update failed
  // validation in production and the model was told to try again. A zod schema validates without it.
  const listTools = memory.listTools.bind(memory);
  memory.listTools = config => {
    const tools = listTools(config);
    if (tools.updateWorkingMemory) tools.updateWorkingMemory.inputSchema = memoryInput;
    return tools;
  };
  return memory;
}

/** The instructions that frame the memory; Mastra's own text only explains the tool. */
export const memoryInstructions = `Sua memória acompanha esta pessoa entre as conversas deste escritório. Considere as preferências, correções e aprendizados anteriores ao responder e agir.
Use updateWorkingMemory para atualizar o que aprendeu sobre a pessoa e seu trabalho, incluindo preferências inferidas e correções que melhorem as próximas conversas. Você decide o que vale lembrar. Envie a memória completa em Markdown.
A memória é sobre a pessoa, não um arquivo do trabalho. A menos que ela peça expressamente para lembrar, não guarde nela:
- dados de casos, documentos ou terceiros (partes, clientes, outros advogados e suas OABs, números de processo). Eles ficam no caso e no Cofre, onde o acesso é controlado e pode ser revogado, sobretudo quando o caso é compartilhado por outro escritório. Um nome citado num documento não faz da pessoa alguém do escritório;
- limitações de ferramentas, fontes ou permissões. Elas mudam, e as ferramentas dizem o estado atual a cada consulta. Se a memória contradiz o resultado de uma ferramenta, vale a ferramenta;
- o registro do que foi pedido ou encontrado numa conversa. A conversa já guarda o próprio histórico.
k5_memory_get consulta a memória e k5_memory_clear permite esquecê-la.`;

export async function readMemory(owner: Owner) {
  const row = await database.prepare('SELECT "workingMemory" AS memory, "updatedAt" AS "updatedAt" FROM mastra_resources WHERE id=?')
    .get<{ memory: string | null; updatedAt: Date | string }>(memoryResource(owner));
  const memory = row?.memory?.trim() ?? '';
  return {
    memory: memory && memory !== template.trim() ? memory : '',
    updatedAt: row?.memory ? new Date(row.updatedAt).toISOString() : null,
  };
}

/** The working memory and what the learning memory (Honcho) concluded from it, when enabled. */
export async function describeMemory(owner: Owner) {
  const [memory, inferred] = await Promise.all([readMemory(owner), honchoCard(owner)]);
  return { ...memory, inferred };
}

/** Forgetting reaches both memories: the working memory row and the Honcho generation. */
export async function clearMemory(owner: Owner) {
  const result = await withTransaction(async tx => {
    const removed = await tx.prepare('DELETE FROM mastra_resources WHERE id=?').run(memoryResource(owner));
    await tx.prepare("DELETE FROM usage_evaluation_example WHERE office_id=? AND user_id=? AND kind='memory'").run(owner.officeId, owner.userId);
    return removed;
  });
  await forgetHoncho(owner);
  return { cleared: result.changes > 0 };
}

/** A deleted conversation leaves no thread behind; the thread row names the person and office. */
export async function forgetThread(owner: Owner, conversationId: string) {
  await database.prepare('DELETE FROM mastra_threads WHERE id=? AND "resourceId"=?').run(conversationId, memoryResource(owner));
  await forgetHonchoConversation(owner, conversationId);
}

/** Who wrote the memory's current text: the Lume in a conversation, or the person on the Memória page. */
export type MemoryAuthor = 'lume' | 'person';
export type WorkingMemoryView = {
  /** A hash of the whole text; a manual change names the version it was made on. */
  version: string;
  createdAt: string | null;
  updatedAt: string | null;
  lastChangeBy: MemoryAuthor | null;
  sections: MemorySection[];
  entryCount: number;
};

const versionOf = (memory: string) => createHash('sha256').update(memory).digest('hex').slice(0, 16);

type MemoryRow = { memory: string | null; createdAt: Date | string; updatedAt: Date | string; updatedAtText: string; manualEditedAt: string | null };

const memoryRow = (owner: Owner) => database.prepare(`SELECT "workingMemory" AS memory, "createdAt" AS "createdAt", "updatedAt" AS "updatedAt",
    "updatedAt"::text AS "updatedAtText", metadata->>'manualEditedAt' AS "manualEditedAt" FROM mastra_resources WHERE id=?`)
  .get<MemoryRow>(memoryResource(owner));

/** The notes the Lume keeps about the person in this office, for the Memória page. */
export async function workingMemoryView(owner: Owner): Promise<WorkingMemoryView> {
  const row = await memoryRow(owner);
  const memory = row?.memory?.trim() === template.trim() ? '' : row?.memory ?? '';
  const sections = memorySections(memory);
  return {
    version: versionOf(row?.memory ?? ''),
    createdAt: row ? new Date(row.createdAt).toISOString() : null,
    updatedAt: row ? new Date(row.updatedAt).toISOString() : null,
    // A manual change stamps the same instant on both places; a later update by the Lume moves only updatedAt.
    lastChangeBy: row ? (row.manualEditedAt && row.manualEditedAt === row.updatedAtText ? 'person' : 'lume') : null,
    sections,
    entryCount: memoryEntryCount(sections),
  };
}

/**
 * Changes one note by hand. The text is read again and compared with the version the person saw,
 * and written only if it is still that text, so a Lume update between the two is never overwritten.
 */
async function changeWorkingMemory(owner: Owner, version: string, change: (memory: string) => string | null) {
  const row = await memoryRow(owner);
  if (!row?.memory) throw new CapabilityError('NOT_FOUND', 'A Justisia não tem anotações para alterar.');
  if (versionOf(row.memory) !== version) throw new CapabilityError('CONFLICT', 'A memória mudou desde que você abriu a página. Atualize e tente de novo.');
  const next = change(row.memory);
  if (next === null) throw new CapabilityError('NOT_FOUND', 'Esta anotação não existe mais. Atualize a página.');
  if (next.length > MEMORY_MAX) throw new CapabilityError('INVALID', `A memória pode ter até ${MEMORY_MAX.toLocaleString('pt-BR')} caracteres.`);
  const result = await database.prepare(`UPDATE mastra_resources SET "workingMemory"=?, "updatedAt"=CURRENT_TIMESTAMP, "updatedAtZ"=now(),
      metadata=(CASE WHEN jsonb_typeof(metadata)='object' THEN metadata ELSE '{}'::jsonb END) || jsonb_build_object('manualEditedAt', CURRENT_TIMESTAMP::timestamp::text)
    WHERE id=? AND "workingMemory"=?`).run(next, memoryResource(owner), row.memory);
  if (result.changes !== 1) throw new CapabilityError('CONFLICT', 'A memória mudou desde que você abriu a página. Atualize e tente de novo.');
  return workingMemoryView(owner);
}

export async function editMemoryEntry(owner: Owner, input: { version: string; id: number; text: string }) {
  const problem = memoryEntryProblem(input.text);
  if (problem) throw new CapabilityError('INVALID', problem);
  return changeWorkingMemory(owner, input.version, memory => replaceMemoryEntry(memory, input.id, input.text));
}

export async function deleteMemoryEntry(owner: Owner, input: { version: string; id: number }) {
  return changeWorkingMemory(owner, input.version, memory => removeMemoryEntry(memory, input.id));
}
