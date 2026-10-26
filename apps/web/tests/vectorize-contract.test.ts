import { testDb } from "./test-setup";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";

import { createAiConnection } from "../src/lib/ai-connections-core";
import { parseCredentialKeyring } from "../src/lib/platform-crypto";
import { enqueueIndexJob, processNextDeletion, processNextIndexJob } from "../src/lib/knowledge/indexing";
import {
  parseVectorizeId, resetVectorIndexForTests, VectorContractError, vectorIndex, vectorizeId, type VectorizeBinding,
} from "../src/lib/knowledge/vector-index";
import { processorBindingRequest, type ProcessorBindings } from "../src/workers/processor-bindings";

/**
 * A local stand-in for Cloudflare Vectorize that enforces the documented contract
 * (developers.cloudflare.com/vectorize/platform/limits and /reference/client-api, read 2026-09-23)
 * and the staging index as it is configured: 1536 dimensions, metadata indexes on generationId and
 * documentId only. The rejection text is the one staging logged for LUME-P.
 */
const DIMENSIONS = 1536;
const INDEXED = new Set(["generationId", "documentId"]);
type Stored = { id: string; values: number[]; namespace: string; metadata: Record<string, string> };

function contractVectorize() {
  const vectors = new Map<string, Stored>();
  const bytes = (value: string) => Buffer.byteLength(value, "utf8");
  const binding: VectorizeBinding = {
    async upsert(batch) {
      if (batch.length > 1000) throw new Error("VECTOR_UPSERT_ERROR (code = 40007): too many vectors");
      for (const vector of batch) {
        if (bytes(vector.id) > 64) throw new Error(`VECTOR_UPSERT_ERROR (code = 40008): id too long; max is 64 bytes, got ${bytes(vector.id)} bytes`);
        if (bytes(vector.namespace) > 64) throw new Error("VECTOR_UPSERT_ERROR (code = 40009): namespace too long");
        if (vector.values.length !== DIMENSIONS) throw new Error(`VECTOR_UPSERT_ERROR (code = 40012): invalid dimension; expected ${DIMENSIONS}, got ${vector.values.length}`);
      }
      for (const vector of batch) vectors.set(vector.id, structuredClone(vector));
      return { mutationId: randomUUID() };
    },
    async query(vector, options) {
      const heavy = options.returnMetadata === "all";
      if (options.topK > (heavy ? 50 : 100)) throw new Error("VECTOR_QUERY_ERROR (code = 40025): topK too large");
      if (vector.length !== DIMENSIONS) throw new Error("VECTOR_QUERY_ERROR (code = 40012): invalid dimension");
      const filter = options.filter as Record<string, { $eq?: string; $in?: string[] }>;
      const matches = [...vectors.values()]
        .filter((stored) => stored.namespace === options.namespace)
        // A filter on a property without a metadata index matches nothing.
        .filter((stored) => Object.entries(filter).every(([key, condition]) => INDEXED.has(key) && (
          condition.$eq !== undefined ? stored.metadata[key] === condition.$eq : condition.$in!.includes(stored.metadata[key]))))
        .map((stored) => ({ id: stored.id, score: cosine(vector, stored.values), metadata: metadataFor(stored, options.returnMetadata) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, options.topK);
      return { matches };
    },
    async deleteByIds(ids) {
      for (const id of ids) vectors.delete(id);
      return { mutationId: randomUUID() };
    },
  };
  return { binding, vectors };
}

function metadataFor(stored: Stored, mode: string | undefined) {
  if (mode === "all") return { ...stored.metadata };
  if (mode === "indexed") return Object.fromEntries(Object.entries(stored.metadata).filter(([key]) => INDEXED.has(key)));
  return undefined;
}

function cosine(a: number[], b: number[]) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** One axis per text, so the nearest chunk to a query is known in advance. */
function embeddingFor(text: string) {
  const values = new Array<number>(DIMENSIONS).fill(0.001);
  values[createHash("sha256").update(text).digest()[0] % DIMENSIONS] = 1;
  return values;
}

/**
 * Routes the processor Container's private binding host through the real outbound handler, and the
 * embedding provider to a local fixture. A throwing binding reaches the Container as `fetch failed`,
 * which is what staging recorded for the failed jobs.
 */
function installNetwork(knowledge: VectorizeBinding) {
  const realFetch = globalThis.fetch;
  const env = { KNOWLEDGE: knowledge, VAULT: { get: async () => null, put: async () => ({}), delete: async () => ({}) } } as ProcessorBindings;
  const embeddingCalls: string[][] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("http://k5-bindings/")) {
      try { return await processorBindingRequest(new Request(url, init), env); }
      catch { throw new TypeError("fetch failed"); }
    }
    if (url === "https://api.openai.com/v1/embeddings") {
      const body = JSON.parse(String(init?.body)) as { input: string[] };
      embeddingCalls.push(body.input);
      return Response.json({ data: body.input.map((text, index) => ({ index, embedding: embeddingFor(text) })) });
    }
    throw new Error(`Rede inesperada no teste: ${url}`);
  }) as typeof globalThis.fetch;
  return { embeddingCalls, restore: () => { globalThis.fetch = realFetch; } };
}

async function seedOfficeWithEmbedding() {
  const userId = randomUUID();
  const officeId = randomUUID();
  await testDb.prepare("INSERT INTO user (id, email, name) VALUES (?, ?, ?)").run(userId, `user-${randomUUID()}@k5.test`, "Pessoa");
  await testDb.prepare("INSERT INTO office (id, name) VALUES (?, ?)").run(officeId, "Escritório");
  await testDb.prepare("INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)").run(randomUUID(), officeId, userId);
  // The platform's connection serves every office; a fresh name per seed keeps reruns independent.
  await createAiConnection(testDb, parseCredentialKeyring(), userId, {
    name: `Embeddings ${officeId.slice(0, 8)}`, provider: "openai", apiKey: "sk-teste-local", models: { embedding: "text-embedding-3-small" },
  });
  return { officeId, userId };
}

/** Chunk ids exactly as vault.ts mints them: a 64-character sha256 hex digest. */
async function seedDocument(officeId: string, userId: string, texts: string[]) {
  const documentId = randomUUID();
  await testDb.prepare(
    `INSERT INTO vault_document (id, office_id, scope, original_name, stored_name, mime_type, byte_size, sha256, created_by, status)
     VALUES (?, ?, 'library', 'contrato.docx', ?, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 10, 'abc', ?, 'ready')`,
  ).run(documentId, officeId, `${officeId}/${documentId}/${randomUUID()}.docx`, userId);
  const chunkIds: string[] = [];
  for (const [ordinal, content] of texts.entries()) {
    const chunkId = createHash("sha256").update(`${documentId}\u0000${ordinal}\u0000p${ordinal}\u0000${content}`).digest("hex");
    chunkIds.push(chunkId);
    await testDb.prepare("INSERT INTO vault_document_chunk (id, office_id, document_id, ordinal, stable_reference, content) VALUES (?, ?, ?, ?, ?, ?)")
      .run(chunkId, officeId, documentId, ordinal, `p${ordinal}`, content);
  }
  return { documentId, chunkIds };
}

async function withContainerVectorize<T>(run: (fake: ReturnType<typeof contractVectorize>, network: ReturnType<typeof installNetwork>) => Promise<T>) {
  const previous = { ...process.env };
  process.env.VECTOR_INDEX_BACKEND = "vectorize";
  process.env.K5_CONTAINER_BINDINGS = "true";
  const fake = contractVectorize();
  const network = installNetwork(fake.binding);
  resetVectorIndexForTests(undefined);
  try { return await run(fake, network); }
  finally {
    network.restore();
    process.env = previous;
    resetVectorIndexForTests(undefined);
  }
}

/** Drains the queue for one job; other test files share the database, so it stops at this job. */
async function runJob(jobId: string) {
  for (let i = 0; i < 20; i++) {
    const row = await testDb.prepare("SELECT status FROM knowledge_index_job WHERE id = ?").get<{ status: string }>(jobId);
    if (row && ["completed", "failed", "cancelled"].includes(row.status)) return row.status;
    await processNextIndexJob();
  }
  return (await testDb.prepare("SELECT status FROM knowledge_index_job WHERE id = ?").get<{ status: string }>(jobId))?.status;
}

test("vectorize: another office never reads these vectors, even naming the same generation and document", async () => {
  await withContainerVectorize(async () => {
    const a = await seedOfficeWithEmbedding();
    const b = await seedOfficeWithEmbedding();
    const doc = await seedDocument(a.officeId, a.userId, ["sigilo profissional"]);
    const queued = (await enqueueIndexJob(a.officeId, doc.documentId))!;
    assert.equal(await runJob(queued.jobId), "completed");

    const index = await vectorIndex();
    const query = Float32Array.from(embeddingFor("sigilo profissional"));
    const hits = await index.query(a.officeId, queued.generationId, query, { documentIds: [doc.documentId], topK: 10 });
    assert.deepEqual(hits.map(hit => hit.chunkId), doc.chunkIds, "each hit maps its Vectorize id back to the chunk");
    assert.deepEqual(await index.query(b.officeId, queued.generationId, query, { documentIds: [doc.documentId], topK: 10 }), []);
  });
});

test("indexing: a worker that lost its lease cannot overwrite the outcome of the one that took it", async () => {
  await withContainerVectorize(async (fake) => {
    const { officeId, userId } = await seedOfficeWithEmbedding();
    const doc = await seedDocument(officeId, userId, ["documento em processamento"]);
    const queued = (await enqueueIndexJob(officeId, doc.documentId))!;
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    fake.binding.upsert = async () => {
      entered();
      await blocked;
      throw new Error("VECTOR_UPSERT_ERROR (code = 40008): rejected fixture upsert");
    };
    const running = processNextIndexJob();
    try {
      await Promise.race([started, running.then(() => { throw new Error("Index worker never reached the pending upsert"); })]);
      const replacement = randomUUID();
      await testDb.prepare("UPDATE knowledge_index_job SET lease_owner = ?, lease_until = ? WHERE id = ? AND status = 'running'")
        .run(replacement, Date.now() + 300_000, queued.jobId);
      const held = await testDb.prepare("SELECT status, lease_owner, error FROM knowledge_index_job WHERE id = ?")
        .get<{ status: string; lease_owner: string; error: string | null }>(queued.jobId);
      assert.equal(held?.status, "running");
      assert.equal(held?.lease_owner, replacement);
      release();
      await running;
      const after = await testDb.prepare("SELECT status, lease_owner, error FROM knowledge_index_job WHERE id = ?")
        .get(queued.jobId);
      assert.deepEqual(after, held, "the stale worker's real failure path cannot clear or requeue the replacement's lease");
    } finally {
      release();
      await running;
      await testDb.prepare("UPDATE knowledge_index_job SET status = 'cancelled', lease_owner = NULL, lease_until = 0 WHERE id = ?")
        .run(queued.jobId);
    }
  });
});

test("vectorize ids: within 64 bytes, reversible, and refused rather than truncated for unknown shapes", () => {
  const generationId = randomUUID();
  const hex = createHash("sha256").update("x").digest("hex");
  const uuid = randomUUID();
  for (const chunkId of [hex, uuid]) {
    const id = vectorizeId(generationId, chunkId);
    assert.ok(Buffer.byteLength(id) <= 64, `${Buffer.byteLength(id)} bytes`);
    assert.deepEqual(parseVectorizeId(id), { generationId, chunkId });
  }
  assert.notEqual(vectorizeId(generationId, hex), vectorizeId(randomUUID(), hex), "generations never share a vector");
  assert.throws(() => vectorizeId(generationId, "trecho-legado"), VectorContractError);
  assert.throws(() => vectorizeId(generationId, hex.toUpperCase()), VectorContractError);
  assert.equal(parseVectorizeId(`${generationId}:${hex}`), undefined, "the rejected legacy form is not mistaken for a valid id");
});

test("vectorize: deleting a document removes exactly its vectors from the index", async () => {
  await withContainerVectorize(async (fake) => {
    const { officeId, userId } = await seedOfficeWithEmbedding();
    const kept = await seedDocument(officeId, userId, ["documento mantido"]);
    const removed = await seedDocument(officeId, userId, ["documento removido", "segunda parte"]);
    for (const doc of [kept, removed]) {
      const queued = (await enqueueIndexJob(officeId, doc.documentId))!;
      assert.equal(await runJob(queued.jobId), "completed");
    }
    assert.equal(fake.vectors.size, 3);

    const queueId = randomUUID();
    await testDb.prepare("INSERT INTO vault_deletion_queue (id, office_id, target_kind, target_ref) VALUES (?, ?, 'vector_document', ?)")
      .run(queueId, officeId, removed.documentId);
    for (let i = 0; i < 20; i++) {
      const row = await testDb.prepare("SELECT completed_at AS done FROM vault_deletion_queue WHERE id = ?").get<{ done: string | null }>(queueId);
      if (row?.done) break;
      await processNextDeletion();
    }
    assert.equal(fake.vectors.size, 1, "the ids the ledger derives are the ids that were written");
    assert.equal([...fake.vectors.values()][0].metadata.documentId, kept.documentId);
  });
});
