import 'server-only';
import { Memory } from '@mastra/memory';
import { PostgresStore } from '@mastra/pg';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authStore, database, withTransaction } from './database';
import type { Owner } from './ai-store';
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
const template = `# Memória do Lume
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
