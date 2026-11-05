import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { testDatabase, testDb } from './test-setup';
import type { WorkspaceContext } from '../src/lib/application/context';
import { listNotifications, registerNativePushDevice, registerPushSubscription, resolveNotificationDestination, unreadCount } from '../src/lib/notifications/repository';
import { notifyReplyReady } from '../src/lib/notifications/reply-ready';
import { projectNextNotification } from '../src/lib/notifications/worker';

async function member(): Promise<WorkspaceContext> {
  const officeId = randomUUID();
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Pessoa');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório da resposta');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId };
}

async function withPhoneAndBrowser(person: WorkspaceContext) {
  process.env.K5_VAPID_KEY_ID = 'test-key';
  process.env.K5_VAPID_PUBLIC_KEY = 'test-public';
  await registerPushSubscription(person, {
    deviceId: randomUUID(), endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, expirationTime: null,
    keys: { p256dh: Buffer.concat([Buffer.from([4]), randomBytes(64)]).toString('base64url'), auth: randomBytes(16).toString('base64url') },
    vapidKeyId: 'test-key', authorizationGeneration: 1,
  }, testDatabase);
  await registerNativePushDevice(person, {
    platform: 'android', token: `fcm-${randomBytes(24).toString('base64url')}`, deviceId: randomUUID(), authorizationGeneration: 1,
  }, testDatabase);
}

test('reply ready: reaches only phones, stays out of the inbox, and opens its conversation', async () => {
  const person = await member();
  await withPhoneAndBrowser(person);
  const conversationId = randomUUID();
  await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)').run(conversationId, person.officeId, person.userId, 'Conversa');
  const now = new Date('2026-11-05T12:00:00.000Z');
  await notifyReplyReady(person, conversationId, 'mensagem-1', testDatabase, now);
  // The same reply never asks twice, as when the turn's final step runs again.
  await notifyReplyReady(person, conversationId, 'mensagem-1', testDatabase, now);
  while (await projectNextNotification(testDatabase, now.toISOString())) { /* Drain global projection. */ }

  const events = await testDb.prepare(`SELECT e.id FROM notification_event e WHERE e.source_id=? AND e.event_type='lume.reply.ready'`).all(conversationId);
  assert.equal(events.length, 1);
  const eventId = String(events[0].id);
  const transports = await testDb.prepare(`SELECT s.transport FROM notification_delivery d JOIN push_subscription s ON s.id=d.subscription_id
    WHERE d.event_id=?`).all(eventId);
  assert.deepEqual(transports.map(item => item.transport), ['fcm']);

  assert.equal((await listNotifications(person, { unreadOnly: true, limit: 25 }, testDatabase)).notifications.length, 0);
  assert.equal(await unreadCount(person, testDatabase), 0);
  assert.equal(await resolveNotificationDestination(person, eventId, testDatabase), `/app/command-center?conversationId=${conversationId}`);
});

test('reply ready: a conversation of someone else is not projected to this person', async () => {
  const person = await member();
  const other = await member();
  const conversationId = randomUUID();
  await testDb.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)').run(conversationId, other.officeId, other.userId, 'Outra');
  const now = new Date('2026-11-05T12:00:00.000Z');
  await notifyReplyReady(person, conversationId, 'mensagem-2', testDatabase, now);
  while (await projectNextNotification(testDatabase, now.toISOString())) { /* Drain global projection. */ }
  const recipients = await testDb.prepare(`SELECT r.user_id FROM notification_recipient r JOIN notification_event e ON e.id=r.event_id
    WHERE e.source_id=?`).all(conversationId);
  assert.equal(recipients.length, 0);
});
