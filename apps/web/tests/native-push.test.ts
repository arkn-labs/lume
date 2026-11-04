import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { testDatabase, testDb } from './test-setup';
import type { WorkspaceContext } from '../src/lib/application/context';
import { nativePushDeviceInput, type NativePushDeviceInput } from '@k5/contracts/notifications/contracts';
import { registerNativePushDevice, registerPushSubscription } from '../src/lib/notifications/repository';
import { revokePushSubscriptionsForUser } from '../src/lib/notifications/revocation';
import { eventInsertStatement } from '../src/lib/notifications/events';
import { deliverNextNotification, projectNextNotification } from '../src/lib/notifications/worker';
import type { PushSender } from '@k5/contracts/notifications/push-contract';

async function member(): Promise<WorkspaceContext> {
  const officeId = randomUUID();
  const userId = randomUUID();
  await testDb.prepare('INSERT INTO user(id,email,name) VALUES(?,?,?)').run(userId, `${userId}@test.local`, 'Pessoa');
  await testDb.prepare('INSERT INTO office(id,name) VALUES(?,?)').run(officeId, 'Escritório do app');
  await testDb.prepare('INSERT INTO office_member(id,office_id,user_id) VALUES(?,?,?)').run(randomUUID(), officeId, userId);
  return { officeId, userId };
}

const androidPhone = (token = `fcm-${randomBytes(24).toString('base64url')}`): NativePushDeviceInput => ({
  platform: 'android', token, deviceId: randomUUID(), deviceLabel: 'Pixel de teste', authorizationGeneration: 1,
});

function browser() {
  process.env.K5_VAPID_KEY_ID = 'test-key';
  process.env.K5_VAPID_PUBLIC_KEY = 'test-public';
  return {
    deviceId: randomUUID(), endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, expirationTime: null,
    keys: { p256dh: Buffer.concat([Buffer.from([4]), randomBytes(64)]).toString('base64url'), auth: randomBytes(16).toString('base64url') },
    vapidKeyId: 'test-key', authorizationGeneration: 1,
  };
}

type StoredRow = { transport: string; vapid_key_id: string | null; encrypted_subscription: string; state: string; device_label: string };
async function row(id: string) {
  return (await testDb.prepare('SELECT transport,vapid_key_id,encrypted_subscription,state,device_label FROM push_subscription WHERE id=?').get(id)) as StoredRow;
}

test('native push: a phone token is validated by platform', () => {
  assert.equal(nativePushDeviceInput.safeParse(androidPhone()).success, true);
  assert.equal(nativePushDeviceInput.safeParse({ ...androidPhone(), token: 'curto' }).success, false);
  const iphone = { platform: 'ios', token: 'ab'.repeat(32), deviceId: randomUUID(), authorizationGeneration: 1 };
  assert.equal(nativePushDeviceInput.safeParse(iphone).success, false, 'an iPhone must say whether its token is sandbox or production');
  assert.equal(nativePushDeviceInput.safeParse({ ...iphone, apnsEnvironment: 'sandbox' }).success, true);
  assert.equal(nativePushDeviceInput.safeParse({ ...iphone, apnsEnvironment: 'sandbox', token: 'não-hex'.repeat(10) }).success, false);
});

test('native push: a phone is stored encrypted, belongs to one account and goes away on sign-out', async () => {
  const person = await member();
  const phone = androidPhone();
  const registered = await registerNativePushDevice(person, phone, testDatabase);
  const listed = registered.subscriptions[0] as { id: string; deviceId: string; transport: string };
  assert.equal(listed.deviceId, phone.deviceId);
  assert.equal(listed.transport, 'fcm');
  const stored = await row(listed.id);
  assert.equal(stored.vapid_key_id, null);
  assert.equal(stored.encrypted_subscription.includes(phone.token), false);

  // The same phone sending again only refreshes its row.
  await registerNativePushDevice(person, { ...phone, deviceLabel: 'Pixel renomeado' }, testDatabase);
  assert.equal((await row(listed.id)).device_label, 'Pixel renomeado');
  assert.equal((await testDb.prepare('SELECT count(*) AS total FROM push_subscription WHERE user_id=?').get(person.userId))!.total, 1);

  const other = await member();
  await assert.rejects(registerNativePushDevice(other, { ...phone, deviceId: randomUUID() }, testDatabase), /associado a outra conta/);

  await revokePushSubscriptionsForUser(testDatabase, person.userId);
  assert.equal((await row(listed.id)).state, 'revoked');
  // A request sent before the sign-out carries the old generation and cannot bring the phone back.
  await assert.rejects(registerNativePushDevice(person, phone, testDatabase), /autorização deste aparelho expirou/);
});

test('native push: an iPhone token is one device whatever its letter case', async () => {
  const person = await member();
  const token = 'AB'.repeat(32);
  const input = { platform: 'ios', token, apnsEnvironment: 'sandbox', deviceId: randomUUID(), authorizationGeneration: 1 } as const;
  await registerNativePushDevice(person, input, testDatabase);
  await registerNativePushDevice(person, { ...input, token: token.toLowerCase() }, testDatabase);
  const rows = await testDb.prepare('SELECT transport FROM push_subscription WHERE user_id=?').all(person.userId);
  assert.deepEqual(rows.map(item => item.transport), ['apns']);
});

test('native push: a person with two browsers and a phone gets one delivery per browser, and none for the phone yet', async () => {
  const person = await member();
  await registerPushSubscription(person, browser(), testDatabase);
  await registerPushSubscription(person, browser(), testDatabase);
  const phone = (await registerNativePushDevice(person, androidPhone(), testDatabase)).subscriptions
    .find(item => (item as { transport: string }).transport === 'fcm') as { id: string };
  const now = '2026-11-04T12:00:00.000Z';
  const eventId = randomUUID();
  await testDatabase.batch([eventInsertStatement(testDatabase, {
    id: eventId, officeId: person.officeId, eventType: 'system.push.test', sourceKind: 'system', sourceId: null,
    sourceVersion: 1, actorUserId: null, intendedRecipientIds: [person.userId], data: {},
    dedupeKey: eventId, createdAt: now, expiresAt: '2026-11-05T12:00:00.000Z',
  })]);
  while (await projectNextNotification(testDatabase, now)) { /* Drain global projection. */ }
  const deliveries = await testDb.prepare(`SELECT s.transport FROM notification_delivery d
    JOIN push_subscription s ON s.id=d.subscription_id WHERE d.event_id=?`).all(eventId);
  assert.deepEqual(deliveries.map(item => item.transport), ['web', 'web']);

  // A delivery that reaches a phone anyway, as a test push does, is cancelled without calling the web sender.
  await testDb.prepare(`INSERT INTO notification_delivery(id,event_id,office_id,user_id,subscription_id,group_key,next_attempt_at,expires_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?)`).run(`phone-${eventId}`, eventId, person.officeId, person.userId, phone.id, 'test', '2000-01-01T00:00:00.000Z',
    '2026-11-05T12:00:00.000Z', now, now);
  const sender: PushSender = { send: async () => ({ accepted: true, statusCode: 201 }) };
  while (await deliverNextNotification(testDatabase, sender, now)) { /* Drain deliveries. */ }
  assert.equal((await testDb.prepare('SELECT state FROM notification_delivery WHERE id=?').get(`phone-${eventId}`))!.state, 'cancelled');
});
