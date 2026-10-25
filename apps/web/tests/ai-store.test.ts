
import { postgresFixture } from './postgres-fixture';
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { conversationBootstrap, createConversation } from "../src/lib/ai-store";

async function fixture() {
  const { db, pool } = await postgresFixture();
  (globalThis as unknown as { k5Database: Promise<unknown> }).k5Database = Promise.resolve({ database: db, store: pool });
  const userA = randomUUID(), userB = randomUUID(), officeA = randomUUID(), officeB = randomUUID();
  (await db.prepare("INSERT INTO user (id,email,name) VALUES (?,?,?),(?,?,?)").run(userA, "a@example.test", "A", userB, "b@example.test", "B"));
  (await db.prepare("INSERT INTO office (id,name) VALUES (?,?),(?,?)").run(officeA, "Alfa Advocacia", officeB, "Beta Advocacia"));
  (await db.prepare("INSERT INTO office_member (id,office_id,user_id) VALUES (?,?,?),(?,?,?)")
    .run(randomUUID(), officeA, userA, randomUUID(), officeB, userB));
  // The raw handle arranges rows; `database` is the async seam every module under test uses.
  return { db, database: db, userA, userB, officeA, officeB };
}

test("chat bootstrap is read-only for an empty history and opens an older owned deep link", async () => {
  const { db, database, userA, officeA } = (await fixture());
  try {
    const owner = { userId: userA, officeId: officeA };
    assert.deepEqual(await conversationBootstrap(database, owner), { conversations: [], conversation: null, messages: [] });
    assert.equal(((await db.prepare('SELECT count(*) AS count FROM ai_conversation').get()) as { count: number }).count, 0);
    const oldest = await createConversation(database, owner);
    (await db.prepare("UPDATE ai_conversation SET updated_at='2000-01-01' WHERE id=?").run(oldest.id));
    for (let index = 0; index < 51; index++) await createConversation(database, owner);
    const result = await conversationBootstrap(database, owner, oldest.id);
    assert.equal(result.conversation?.id, oldest.id);
    assert.equal(result.conversations.length, 51);
    assert.ok(result.conversations.some(item => item.id === oldest.id));
  } finally { (await db.close()); }
});
