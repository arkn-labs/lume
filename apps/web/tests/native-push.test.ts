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
import { PushTransportError, type PushSender } from '@k5/contracts/notifications/push-contract';
import type { NativePushMessage, NativePushSender } from '../src/lib/notifications/native-push';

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

test('native push: after a sign-out the same phone can be registered by another account', async () => {
  const first = await member();
  const phone = androidPhone();
  const before = (await registerNativePushDevice(first, phone, testDatabase)).subscriptions[0] as { id: string };
  await revokePushSubscriptionsForUser(testDatabase, first.userId);

  const second = await member();
  const after = (await registerNativePushDevice(second, { ...phone, deviceId: randomUUID() }, testDatabase)).subscriptions[0] as { id: string; state: string };
  assert.equal(after.state, 'active');
  assert.equal((await row(before.id)).state, 'revoked', 'the first account keeps its revoked row and its history');

  // The first account cannot take the phone back while the second one holds it.
  await testDb.prepare('UPDATE notification_preference SET revocation_generation=1 WHERE user_id=?').run(first.userId);
  await assert.rejects(registerNativePushDevice(first, phone, testDatabase), /associado a outra conta/);

  // A request with a stale generation releases nothing: the token stays on the row of whoever held it last.
  await revokePushSubscriptionsForUser(testDatabase, second.userId);
  const third = await member();
  await assert.rejects(registerNativePushDevice(third, { ...phone, deviceId: randomUUID(), authorizationGeneration: 7 }, testDatabase), /autorização deste aparelho expirou/);
  const held = await testDb.prepare('SELECT endpoint_hash FROM push_subscription WHERE id=?').get(after.id) as { endpoint_hash: string };
  assert.equal(held.endpoint_hash.startsWith('released:'), false);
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

async function pushEvent(person: WorkspaceContext, now: string) {
  const eventId = randomUUID();
  await testDatabase.batch([eventInsertStatement(testDatabase, {
    id: eventId, officeId: person.officeId, eventType: 'system.push.test', sourceKind: 'system', sourceId: null,
    sourceVersion: 1, actorUserId: null, intendedRecipientIds: [person.userId], data: {},
    dedupeKey: eventId, createdAt: now, expiresAt: '2026-11-06T12:00:00.000Z',
  })]);
  while (await projectNextNotification(testDatabase, now)) { /* Drain global projection. */ }
  return eventId;
}

const webSender: PushSender = { send: async () => ({ accepted: true, statusCode: 201 }) };
const deliveryStates = async (eventId: string) => (await testDb.prepare(`SELECT s.transport,d.state,d.error_code FROM notification_delivery d
  JOIN push_subscription s ON s.id=d.subscription_id WHERE d.event_id=? ORDER BY s.transport`).all(eventId))
  .map(item => `${item.transport}:${item.state}${item.error_code ? `:${item.error_code}` : ''}`);

test('native push: two browsers and a phone each get a delivery, and the phone shows only generic text', async () => {
  const person = await member();
  await registerPushSubscription(person, browser(), testDatabase);
  await registerPushSubscription(person, browser(), testDatabase);
  const phone = androidPhone();
  await registerNativePushDevice(person, phone, testDatabase);
  const now = '2026-11-05T12:00:00.000Z';
  const eventId = await pushEvent(person, now);
  const sent: NativePushMessage[] = [];
  const fcm: NativePushSender = { send: async (message) => { sent.push(message); return { accepted: true, statusCode: 200 }; } };
  while (await deliverNextNotification(testDatabase, webSender, now, { fcm })) { /* Drain deliveries. */ }
  assert.deepEqual(await deliveryStates(eventId), ['fcm:accepted', 'web:accepted', 'web:accepted']);
  const toPhone = sent.find(message => message.notificationId === eventId)!;
  assert.equal(toPhone.token, phone.token);
  assert.deepEqual({ title: toPhone.title, body: toPhone.body }, { title: 'Lume', body: 'Notificação de teste' });
});

test('native push: a phone the provider forgot is retired, and a service left unconfigured cancels without blocking', async () => {
  const person = await member();
  const registered = await registerNativePushDevice(person, androidPhone(), testDatabase);
  const phoneId = (registered.subscriptions[0] as { id: string }).id;
  const unconfigured = await pushEvent(person, '2026-11-05T12:00:00.000Z');
  while (await deliverNextNotification(testDatabase, webSender, '2026-11-05T12:00:00.000Z')) { /* Drain deliveries. */ }
  assert.deepEqual(await deliveryStates(unconfigured), ['fcm:cancelled:transport_unconfigured']);

  const forgotten = await pushEvent(person, '2026-11-05T12:01:00.000Z');
  const fcm: NativePushSender = { send: async () => { throw new PushTransportError(410, null, '410_UNREGISTERED'); } };
  while (await deliverNextNotification(testDatabase, null, '2026-11-05T12:01:00.000Z', { fcm })) { /* Drain deliveries. */ }
  assert.deepEqual(await deliveryStates(forgotten), ['fcm:expired:http_410']);
  assert.equal((await row(phoneId)).state, 'invalid');
});
