import { testDb } from './test-setup';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { encryptCredential, parseCredentialKeyring } from '../src/lib/platform-crypto';
import { withPersonalChatEnvironment } from '../src/lib/personal-chat/environment';
import { sendPersonalEmail, withPersonalEmailTransport } from '../src/lib/personal-chat/email-transport';
import { runPersonalEmailPass } from '../src/lib/personal-chat/email-worker';

const env = { CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_EMAIL_API_TOKEN: 'test-email-token', TISES_MESSAGES_FROM: 'mensagens@tises.test', BETTER_AUTH_URL: 'https://tises.test', K5_CREDENTIALS_KEY: Buffer.alloc(32, 61).toString('base64') };
const input = { to: 'destino@example.test', subject: 'Mensagem', text: 'Conteúdo', html: '<p>Conteúdo</p>' };

async function fixture() {
  const userId = randomUUID(), sessionId = randomUUID(), threadId = randomUUID(), invitationId = randomUUID(), messageId = randomUUID(), outboxId = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const encrypted = encryptCredential(token, parseCredentialKeyring(env.K5_CREDENTIALS_KEY));
  await testDb.prepare('INSERT INTO "user"(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@tises.test`, 'Advogada de teste');
  await testDb.prepare(`INSERT INTO session(id,userId,token,expiresAt,createdAt,updatedAt) VALUES(?,?,?,CURRENT_TIMESTAMP+INTERVAL '1 day',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`).run(sessionId, userId, randomUUID());
  await testDb.prepare('INSERT INTO personal_thread(id,created_by) VALUES(?,?)').run(threadId, userId);
  await testDb.prepare('INSERT INTO personal_thread_participant(thread_id,user_id) VALUES(?,?)').run(threadId, userId);
  await testDb.prepare(`INSERT INTO personal_thread_invitation(id,thread_id,normalized_email,token_hash,encrypted_token,invited_by,expires_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP+INTERVAL '7 days')`).run(invitationId, threadId, input.to, createHash('sha256').update(token).digest('hex'), encrypted, userId);
  await testDb.prepare(`INSERT INTO personal_message(id,thread_id,sequence,sender_user_id,sender_session_id,client_message_id,input_hash,body_kind,body_json) VALUES(?,?,1,?,?,?,?,'text',?::jsonb)`).run(messageId, threadId, userId, sessionId, randomUUID(), 'hash', JSON.stringify({ kind: 'text', text: 'Olá <cliente> & equipe' }));
  await testDb.prepare(`INSERT INTO personal_email_outbox(id,message_id,thread_id,invitation_id,recipient_email,encrypted_action_token) VALUES(?,?,?,?,?,?)`).run(outboxId, messageId, threadId, invitationId, input.to, encrypted);
  return { userId, sessionId, threadId, invitationId, outboxId, token };
}
async function state(id: string) { return testDb.prepare('SELECT state,error_code,attempts,encrypted_action_token FROM personal_email_outbox WHERE id=?').get<{ state: string; error_code: string | null; attempts: number; encrypted_action_token: string }>(id); }
function run<T>(fetcher: Parameters<typeof withPersonalEmailTransport>[0], action: () => T) { return withPersonalChatEnvironment(env, () => withPersonalEmailTransport(fetcher, action)); }

test('revoked session and blocked conversation cancel pending external sends', async () => {
  for (const revoke of ['session', 'block'] as const) {
    const f = await fixture();
    if (revoke === 'session') await testDb.prepare('DELETE FROM session WHERE id=?').run(f.sessionId);
    else await testDb.prepare('UPDATE personal_thread_participant SET blocked_at=CURRENT_TIMESTAMP WHERE thread_id=?').run(f.threadId);
    await run(async () => { assert.fail('The provider must not receive revoked messages.'); }, () => runPersonalEmailPass({ max: 1 }));
    assert.equal((await state(f.outboxId))?.state, 'cancelled');
  }
});

test('only an explicit recipient outcome is treated as accepted', async () => {
  const cases = [
    { body: { success: true, result: { queued: ['someone-else@example.test'] } }, status: 200, expected: 'unknown' },
    { body: { success: true, result: { permanent_bounces: [input.to] } }, status: 200, expected: 'failed' },
    { body: { success: false, errors: [{ code: 10004 }] }, status: 429, expected: 'retry' },
    { body: { success: false, errors: [{ code: 10001 }] }, status: 400, expected: 'failed' },
    { body: { success: true, result: { queued: [input.to] } }, status: 200, expected: 'accepted' },
  ];
  for (const item of cases) {
    const result = await run(async () => Response.json(item.body, { status: item.status }), () => sendPersonalEmail(input));
    assert.equal(result.state, item.expected);
  }
});

test('a send_email binding that never answers ends as unknown after 10 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hung = { send: () => new Promise<never>(() => undefined) };
  const message = { to: 'ana@example.test', subject: 'Confirme seu e-mail no Lume', text: 'texto', html: '<p>texto</p>' };
  const pending = withPersonalChatEnvironment({ EMAIL: hung, TISES_MESSAGES_FROM: 'nao-responda@notify.justisia.com.br' }, () => sendPersonalEmail(message));
  // Let the send reach its race before the clock moves.
  for (let i = 0; i < 5; i++) await Promise.resolve();
  t.mock.timers.tick(10_000);
  assert.deepEqual(await pending, { state: 'unknown', code: 'timeout' });
});
