import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { database, withPostgres } from '../../src/lib/database';
import { createConversation, saveMessages } from '../../src/lib/ai-store';
import { recordMemoryExample } from '../../src/lib/usage-evaluation/record';

const connectionString = process.env.DATABASE_URL;
if (!connectionString || !['localhost', '127.0.0.1'].includes(new URL(connectionString).hostname)) throw new Error('Use somente o banco de testes em loopback.');
const pool = new pg.Pool({ connectionString, max: 1 });
try {
  await withPostgres(pool, async () => {
    const userId = process.argv[2];
    const owner = await database.prepare('SELECT m.office_id,u.email FROM office_member m JOIN "user" u ON u.id=m.user_id WHERE m.user_id=?')
      .get<{ office_id: string; email: string }>(userId);
    if (!owner?.email.endsWith('@k5.test')) throw new Error('Use uma conta E2E exclusiva.');
    const context = { userId, officeId: owner.office_id };
    const conversation = await createConversation(database, context), messageId = randomUUID();
    const text = 'Prefiro minutas objetivas, com parágrafos curtos.';
    await saveMessages(database, context, conversation.id, [{ id: messageId, role: 'user', parts: [{ type: 'text', text }] }]);
    await recordMemoryExample(context, { conversationId: conversation.id, messageId, text, changed: true, requestedModel: 'e2e-fixture' });
    process.stdout.write(JSON.stringify({ conversationId: conversation.id, text }));
  });
} finally { await pool.end(); }
