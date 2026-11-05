import { database as defaultDatabase, type Database } from '@/lib/database';
import { eventInsertStatement } from './events';

/** A reply the person has not looked at within this hour is no longer worth a push. */
const REPLY_PUSH_LIFETIME_MS = 60 * 60_000;

/**
 * Tells the person's phones that the Lume finished a reply asked from the app. The phone shows it only when
 * the app is not on screen: in front, expo-notifications keeps it silent, and the answer is already visible.
 * The event never enters the inbox (policy PHONE_ONLY_EVENTS) and opens the conversation when tapped.
 */
export async function notifyReplyReady(owner: { officeId: string; userId: string }, conversationId: string, messageId: string,
  db: Database = defaultDatabase, now = new Date()) {
  await db.batch([eventInsertStatement(db, {
    id: crypto.randomUUID(), officeId: owner.officeId, eventType: 'lume.reply.ready', sourceKind: 'conversation', sourceId: conversationId,
    sourceVersion: null, actorUserId: null, intendedRecipientIds: [owner.userId], data: {},
    dedupeKey: `lume-reply:${conversationId}:${messageId}`, createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + REPLY_PUSH_LIFETIME_MS).toISOString(),
  })]);
}
