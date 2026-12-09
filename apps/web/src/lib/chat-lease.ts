import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { UIMessage } from 'ai';
import { database, type Transaction } from './database';
import { conversationTitle, type Owner } from './ai-store';
import { CapabilityError } from './capabilities/errors';

export const MAX_RUNNING_TURNS_PER_USER = 3;
export const TURN_LEASE_MS = 300_000;
export const TURN_ABORT_MARGIN_MS = 60_000;
export const TURN_RENEW_INTERVAL_MS = 60_000;
export const TURN_MAX_MS = 900_000;

export type TurnLease = { token: string; expiresAt: number; admittedAt?: number };

/**
 * Work deadline for a turn. Person-started turns renew their short liveness lease and run up to
 * `maxTurnMs` from admission; delegated turns stay within their single initial lease window.
 */
export function turnDeadline(lease: TurnLease, options: { delegated?: boolean; maxTurnMs?: number } = {}): number {
  if (options.delegated) return lease.expiresAt - TURN_ABORT_MARGIN_MS;
  const admittedAt = lease.admittedAt ?? (lease.expiresAt - TURN_LEASE_MS);
  return admittedAt + (options.maxTurnMs ?? TURN_MAX_MS);
}

const CLOCK = 'WITH clock AS (SELECT (extract(epoch FROM clock_timestamp()) * 1000)::bigint AS now)';

export class TurnRefused extends CapabilityError {
  constructor(readonly reason: 'busy' | 'limit') {
    super(reason === 'busy' ? 'CONFLICT' : 'RATE_LIMITED', reason === 'busy'
      ? 'Aguarde a resposta atual.'
      : `Você já tem ${MAX_RUNNING_TURNS_PER_USER} respostas da Justisia em andamento. Aguarde uma terminar ou use Parar em outra conversa.`);
  }
}

export class TurnFenced extends CapabilityError {
  constructor() { super('CONFLICT', 'Esta resposta foi substituída por outra. Reabra a conversa.'); }
}

/**
 * Takes the lease of one of the person's conversations inside the caller's transaction, so what the
 * caller wrote there is undone with a refusal. The advisory lock serializes one person's
 * admissions until the caller commits: under READ COMMITTED, two counts running side by side would
 * both see room for one more turn.
 */
export async function admitTurn(tx: Transaction, owner: Owner, conversationId: string): Promise<TurnLease> {
  await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))').get(`lume:chat-turns:${owner.userId}`);
  const row = await tx.prepare(`${CLOCK}
    SELECT clock.now, c.busy_until > clock.now AS busy,
      (SELECT count(*) FROM ai_conversation r WHERE r.user_id = ? AND r.busy_until > 0 AND r.busy_until > clock.now AND r.id <> c.id) AS running
    FROM clock, ai_conversation c WHERE c.id = ? AND c.office_id = ? AND c.user_id = ?`)
    .get<{ now: number; busy: boolean; running: number }>(owner.userId, conversationId, owner.officeId, owner.userId);
  if (!row) throw new CapabilityError('NOT_FOUND', 'Conversa não encontrada.');
  if (row.busy) throw new TurnRefused('busy');
  if (row.running >= MAX_RUNNING_TURNS_PER_USER) throw new TurnRefused('limit');
  const lease: TurnLease = { token: randomUUID(), admittedAt: row.now, expiresAt: row.now + TURN_LEASE_MS };
  const claimed = await tx.prepare('UPDATE ai_conversation SET busy_until = ?, run_token = ? WHERE id = ? AND office_id = ? AND user_id = ? AND busy_until <= ?')
    .run(lease.expiresAt, lease.token, conversationId, owner.officeId, owner.userId, row.now);
  if (!claimed.changes) throw new TurnRefused('busy');
  return lease;
}

/** Whether the turn still holds an unexpired lease: a start that does not is refused. */
export async function holdsTurn(owner: Owner, conversationId: string, lease: TurnLease) {
  return Boolean(await database.prepare(`${CLOCK}
    SELECT 1 AS held FROM clock, ai_conversation WHERE id = ? AND office_id = ? AND user_id = ? AND run_token = ? AND busy_until > clock.now`)
    .get(conversationId, owner.officeId, owner.userId, lease.token));
}

/**
 * Extends an unexpired lease by another `TURN_LEASE_MS` on the database clock. Returns the new
 * `busy_until`, or null when no row matched: the lease expired or another turn holds the conversation.
 */
export async function renewTurn(owner: Owner, conversationId: string, lease: TurnLease): Promise<number | null> {
  const row = await database.prepare(`${CLOCK}
    UPDATE ai_conversation
    SET busy_until = clock.now + ?
    FROM clock
    WHERE id = ? AND office_id = ? AND user_id = ? AND run_token = ? AND busy_until > clock.now
    RETURNING busy_until`)
    .get<{ busy_until: number }>(TURN_LEASE_MS, conversationId, owner.officeId, owner.userId, lease.token);
  return row ? Number(row.busy_until) : null;
}

/**
 * Keeps a running turn's lease alive. Every `intervalMs` a beat renews the lease, in the caller's
 * async context, where `withPostgres` bound the pool (Durable Object, tests).
 * - `onLost`: the database renewed no row, a definite answer. The conversation is no longer this
 *   turn's, which must write nothing more.
 * - `onError`: a beat failed (connection, timeout). The turn goes on and the next beat tries again.
 * - `onExpiring`: no beat has succeeded and the last expiry known is `TURN_ABORT_MARGIN_MS` away.
 *   The turn stops there, as a turn without renewal does, so it never works past its own lease.
 * Timers are unref'd: they never keep a Node process alive. `stop` waits for a beat in flight.
 */
export function startLeaseHeartbeat(owner: Owner, conversationId: string, lease: TurnLease, options: {
  intervalMs?: number;
  onLost: () => void;
  onExpiring: () => void;
  onError?: (error: unknown) => void;
}): { stop: () => Promise<void> } {
  const intervalMs = options.intervalMs ?? TURN_RENEW_INTERVAL_MS;
  const runInContext: <R>(fn: () => R) => R = typeof AsyncLocalStorage.snapshot === 'function'
    ? AsyncLocalStorage.snapshot()
    : fn => fn();
  let stopped = false;
  let beat: ReturnType<typeof setTimeout> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let inflight: Promise<void> | null = null;

  const end = () => {
    stopped = true;
    clearTimeout(beat);
    clearTimeout(expiry);
  };
  // Local clock against the database's `busy_until`, as the turn deadline always was.
  const watch = (expiresAt: number) => {
    clearTimeout(expiry);
    expiry = setTimeout(() => {
      if (stopped) return;
      end();
      options.onExpiring();
    }, Math.max(0, expiresAt - TURN_ABORT_MARGIN_MS - Date.now()));
    (expiry as { unref?: () => void }).unref?.();
  };
  const schedule = () => {
    beat = setTimeout(() => {
      if (stopped) return;
      inflight = runInContext(async () => {
        try {
          const extended = await renewTurn(owner, conversationId, lease);
          if (stopped) return;
          if (extended === null) {
            end();
            options.onLost();
          } else {
            watch(extended);
          }
        } catch (error) {
          if (!stopped) options.onError?.(error);
        } finally {
          inflight = null;
          if (!stopped) schedule();
        }
      });
    }, intervalMs);
    (beat as { unref?: () => void }).unref?.();
  };

  watch(lease.expiresAt);
  schedule();
  return {
    async stop() {
      end();
      if (inflight) await inflight;
    },
  };
}

/** Stores the history while the turn keeps its lease. False: another turn holds it, and nothing was written. */
export async function writeTurnHistory(owner: Owner, conversationId: string, lease: TurnLease, messages: UIMessage[]) {
  const result = await database.prepare('UPDATE ai_conversation SET messages = ?, title = CASE WHEN title_custom THEN title ELSE ? END, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND office_id = ? AND user_id = ? AND run_token = ?')
    .run(JSON.stringify(messages), conversationTitle(messages), conversationId, owner.officeId, owner.userId, lease.token);
  return result.changes === 1;
}

/**
 * Frees the lease, storing the final history in the same write when given. False: another turn
 * holds the conversation now, and neither its lease nor its history changed.
 */
export async function releaseTurn(owner: Owner, conversationId: string, lease: TurnLease, messages?: UIMessage[]) {
  const result = messages
    ? await database.prepare(`UPDATE ai_conversation SET busy_until = 0, run_token = NULL, messages = ?, title = CASE WHEN title_custom THEN title ELSE ? END, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND office_id = ? AND user_id = ? AND run_token = ?`)
      .run(JSON.stringify(messages), conversationTitle(messages), conversationId, owner.officeId, owner.userId, lease.token)
    : await database.prepare('UPDATE ai_conversation SET busy_until = 0, run_token = NULL WHERE id = ? AND office_id = ? AND user_id = ? AND run_token = ?')
      .run(conversationId, owner.officeId, owner.userId, lease.token);
  return result.changes === 1;
}
