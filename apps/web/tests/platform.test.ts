import { postgresFixture } from './postgres-fixture';
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { AI_PROVIDERS, AiConnectionError, connectionInputSchema, connectionPatchSchema, connectionTestSchema, createAiConnection, deleteAiConnection, testAiConnection, updateAiConnection } from "../src/lib/ai-connections-core";
import { resolveTaskModelFromDatabase, updateModelAssignment } from "../src/lib/ai-assignments-core";
import { PlatformRequestError, readPlatformJson } from "../src/lib/platform-core";
import { encryptCredential } from "../src/lib/platform-crypto";
import { DEFAULT_CHAT_MODEL } from "../src/lib/ai-defaults";
import type { Database } from "../src/lib/database";

async function fixture() {
  const { db } = await postgresFixture();
  const admin = randomUUID(), outsider = randomUUID(), officeA = randomUUID(), officeB = randomUUID();
  (await db.prepare("INSERT INTO user (id,email,name) VALUES (?,?,?),(?,?,?)").run(admin, "admin@example.test", "Admin", outsider, "other@example.test", "Other"));
  (await db.prepare("INSERT INTO office (id,name) VALUES (?,?),(?,?)").run(officeA, "Alfa Advocacia", officeB, "Beta Advocacia"));
  return { db, database: db, admin, outsider, officeA, officeB, key: randomBytes(32) };
}

/** Points the agent group at a connection and model, the way the administration does. */
const assignAgent = (db: Database, admin: string, connectionId: string, modelId: string) =>
  updateModelAssignment(db, admin, { scope: "group", target: "agent", model: { mode: "explicit", connectionId, modelId }, effort: { mode: "inherit" } });

test("connection test accepts any enabled connection, hides provider failures and audits without secrets", async () => {
  const { db, database, admin, officeB, key } = (await fixture());
  const chat = await createAiConnection(database, key, admin, { name: "Conversa", provider: "openai", apiKey: "sk-chat-test-secret" });
  const extraction = await createAiConnection(database, key, admin, { name: "Extração", provider: "anthropic", apiKey: "sk-extract-test-secret" });
  await updateModelAssignment(database, admin, { scope: "group", target: "extraction", model: { mode: "explicit", connectionId: extraction.id, modelId: "claude-extract" }, effort: { mode: "provider_default" } });
  // A per-office row from before 0022 cannot be tested through the platform.
  const legacy = randomUUID();
  await db.prepare(`INSERT INTO ai_connection (id, office_id, name, provider, encrypted_api_key, api_key_hint, chat_model) VALUES (?, ?, 'Outro', 'google', ?, '••••', 'gem')`)
    .run(legacy, officeB, encryptCredential("sk-office-b-test", key));
  const sent: string[] = [];
  const ok = async (config: { apiKey: string; modelId: string }) => { sent.push(`${config.apiKey}:${config.modelId}`); };
  // A connection that serves a task is tested with that task's model.
  assert.deepEqual(await testAiConnection(database, key, admin, extraction.id, ok), { modelId: "claude-extract" });
  assert.deepEqual(sent, ["sk-extract-test-secret:claude-extract"]);
  // One that serves nothing directly is tested with Lume's default for its provider.
  assert.deepEqual(await testAiConnection(database, key, admin, chat.id, ok), { modelId: DEFAULT_CHAT_MODEL.openai });
  await assert.rejects(testAiConnection(database, key, admin, legacy, ok), (error) => error instanceof AiConnectionError && error.code === "not_found");
  const leaky = async () => { throw new Error("401 Incorrect API key provided: sk-cha****cret"); };
  await assert.rejects(testAiConnection(database, key, admin, chat.id, leaky), (error) => error instanceof AiConnectionError && error.code === "provider"
    && error.message === "O provider recusou a requisição de teste. Confira a chave e o modelo.");
  await updateAiConnection(database, key, admin, chat.id, { enabled: false });
  await assert.rejects(testAiConnection(database, key, admin, chat.id, ok), (error) => error instanceof AiConnectionError && error.code === "disabled");
  const rows = (await db.prepare("SELECT actor_user_id, office_id, connection_id, details_json FROM platform_audit_log WHERE action = 'ai_connection.tested' ORDER BY created_at,id").all()) as Array<{ actor_user_id: string; office_id: string | null; connection_id: string; details_json: string }>;
  assert.deepEqual(rows.map((row) => [row.actor_user_id, row.office_id, row.connection_id, JSON.parse(row.details_json).modelId, JSON.parse(row.details_json).result]), [
    [admin, null, extraction.id, "claude-extract", "ok"], [admin, null, chat.id, DEFAULT_CHAT_MODEL.openai, "ok"], [admin, null, chat.id, DEFAULT_CHAT_MODEL.openai, "failed"],
  ]);
  assert.equal(/sk-|Incorrect/.test(JSON.stringify(rows)), false);
});

test("request bodies are size-capped and schema-validated", async () => {
  const body = (value: unknown) => new Request("https://k5.example/api", { method: "POST", body: typeof value === "string" ? value : JSON.stringify(value) });
  const status = async (promise: Promise<unknown>) => { try { await promise; return 200; } catch (error) { return error instanceof PlatformRequestError ? error.status : 500; } };
  const valid = { name: "Principal", provider: "openai", apiKey: "sk-x", models: { embedding: "text-embedding-3-small" } };
  assert.deepEqual(await readPlatformJson(body(valid), connectionInputSchema), valid);
  assert.equal(await status(readPlatformJson(body({ ...valid, provider: "mistral" }), connectionInputSchema)), 400);
  // Task models moved to the assignments: a body that still sends them is refused, not silently ignored.
  assert.equal(await status(readPlatformJson(body({ ...valid, models: { chat: "gpt" } }), connectionInputSchema)), 400);
  assert.equal(await status(readPlatformJson(body({ models: { drafting: "gpt" } }), connectionPatchSchema)), 400);
  assert.equal(await status(readPlatformJson(body({ ...valid, officeId: "outro" }), connectionInputSchema)), 400);
  assert.equal(await status(readPlatformJson(body({ enabled: "sim" }), connectionPatchSchema)), 400);
  assert.equal(await status(readPlatformJson(body({ task: "chat" }), connectionTestSchema)), 400);
  assert.deepEqual(await readPlatformJson(body({}), connectionTestSchema), {});
  assert.equal(await status(readPlatformJson(body("{not json"), connectionPatchSchema)), 400);
  assert.equal(await status(readPlatformJson(new Request("https://k5.example/api", { method: "POST" }), connectionPatchSchema)), 400);
  assert.equal(await status(readPlatformJson(body({ ...valid, apiKey: "x".repeat(20_000) }), connectionInputSchema)), 413);
  const stream = new ReadableStream({ start(controller) { for (let i = 0; i < 20; i++) controller.enqueue(new TextEncoder().encode("x".repeat(1000))); controller.close(); } });
  assert.equal(await status(readPlatformJson(new Request("https://k5.example/api", { method: "POST", body: stream, duplex: "half" } as RequestInit), connectionPatchSchema)), 413);
});

test("every supported provider can be stored and resolved with its own credential", async () => {
  const { database, admin, key } = (await fixture());
  for (const provider of AI_PROVIDERS) {
    const created = await createAiConnection(database, key, admin, { name: `Conexão ${provider}`, provider, apiKey: `sk-${provider}-live` });
    assert.equal(created.provider, provider);
    await assignAgent(database, admin, created.id, `${provider}-chat-model`);
    const config = await resolveTaskModelFromDatabase(database, key, "agent.chat");
    assert.equal(config.provider, provider);
    assert.equal(config.modelId, `${provider}-chat-model`);
    assert.equal(config.apiKey, `sk-${provider}-live`);
    assert.equal(JSON.stringify(created).includes(`sk-${provider}-live`), false);
    await updateModelAssignment(database, admin, { scope: "group", target: "agent", model: { mode: "inherit" }, effort: { mode: "inherit" } });
    await deleteAiConnection(database, admin, created.id);
  }
});
