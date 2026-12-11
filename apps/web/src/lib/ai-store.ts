import { randomUUID } from 'node:crypto';
import type { Database, Transaction } from './database';
import type { UIMessage } from 'ai';
import { restoreApprovalDecisions } from './chat-approval-store';
import { titleFromRequest } from './conversation-title';

export type Owner = { officeId: string; userId: string };
export type RunRow = { billing_origin_id?: string | null; id: string; office_id: string; user_id: string; kind: 'chronology' | 'draft'; input: string; status: string; progress: number; error: string | null; artifact_id: string | null; lease_token: string; attempts: number; model_provider: string | null; model_id: string | null; model_plan: unknown; created_at: string };
export type ArtifactRow = { id: string; office_id: string; user_id: string; title: string; content: string; version: number; status: string; source_refs: string; validation_issues: string; template_id: string | null; run_id: string | null;
  kind: 'draft' | 'chronology' | 'document' | 'page'; conversation_id: string | null; created_by_agent: boolean;
  include_office_header?: boolean; include_office_template?: boolean;
  /** Set while the drafting model writes the document outside the chat turn (0127_artifact_drafting.sql). */
  drafting?: 'running' | 'failed' | null; drafting_error?: string | null; drafting_started_at?: string | Date | null };

export async function createConversation(db: Database, owner: Owner) {
  const id = randomUUID();
  await db.prepare('INSERT INTO ai_conversation(id,office_id,user_id,title) VALUES(?,?,?,?)').run(id, owner.officeId, owner.userId, 'Nova conversa');
  return { id, title: 'Nova conversa', updatedAt: new Date().toISOString() };
}
export async function conversation(db: Database, owner: Owner, id: string) {
  const row = await db.prepare('SELECT id,title,updated_at AS updatedAt,messages FROM ai_conversation WHERE id=? AND office_id=? AND user_id=?').get(id, owner.officeId, owner.userId) as { id: string; title: string; updatedAt: string; messages: string } | undefined;
  return row ? { conversation: { id: row.id, title: row.title, updatedAt: row.updatedAt }, messages: await restoreApprovalDecisions(db, owner, JSON.parse(row.messages) as UIMessage[]) } : null;
}

/** Read-only initial chat state. Both the list and a deep link are scoped to the session owner. */
export async function conversationBootstrap(db: Database, owner: Owner, preferredId = '') {
  const conversations = await db.prepare(
    'SELECT id,title,updated_at AS updatedAt FROM ai_conversation WHERE office_id=? AND user_id=? ORDER BY updated_at DESC LIMIT 50'
  ).all(owner.officeId, owner.userId) as Array<{ id: string; title: string; updatedAt: string }>;
  const preferred = preferredId ? await conversation(db, owner, preferredId) : null;
  const selected = preferred ?? (conversations[0] ? await conversation(db, owner, conversations[0].id) : null);
  if (preferred && !conversations.some(item => item.id === preferred.conversation.id)) conversations.push(preferred.conversation);
  return { conversations, conversation: selected?.conversation ?? null, messages: selected?.messages ?? [] };
}

export type ChatBootstrap = Awaited<ReturnType<typeof conversationBootstrap>>;
/**
 * Merges an incoming user message into stored history.
 * - New message id: append.
 * - Known message id (regenerate, or editing an earlier message): replace that
 *   message in place and drop everything after it (e.g. the stale assistant reply),
 *   so retries never duplicate the user turn.
 */
export function mergeHistory(stored: UIMessage[], incoming: UIMessage): UIMessage[] {
  const index = stored.findIndex(m => m.id === incoming.id);
  if (index === -1) return [...stored, incoming];
  return [...stored.slice(0, index), incoming];
}
export function conversationTitle(messages: UIMessage[]) {
  const first = messages.find(m => m.role === 'user')?.parts.find(p => p.type === 'text');
  return first?.type === 'text' ? titleFromRequest(first.text) : 'Nova conversa';
}
export async function saveMessages(db: Database, owner: Owner, id: string, messages: UIMessage[]) {
  await db.prepare('UPDATE ai_conversation SET messages=?,title=CASE WHEN title_custom THEN title ELSE ? END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND office_id=? AND user_id=?').run(JSON.stringify(messages), conversationTitle(messages), id, owner.officeId, owner.userId);
}

/** A rename is metadata only: updated_at continues to mean the last message activity. */
export async function renameConversation(db: Database, owner: Owner, id: string, title: string) {
  return await db.prepare(`UPDATE ai_conversation SET title=?,title_custom=TRUE
    WHERE id=? AND office_id=? AND user_id=? RETURNING id,title,updated_at AS updatedAt`)
    .get<{ id: string; title: string; updatedAt: string }>(title, id, owner.officeId, owner.userId);
}
export async function claimRun(db: Database): Promise<RunRow | undefined> {
  const now = Date.now();
  const token = randomUUID();
  return await db.prepare(`UPDATE ai_run SET status='running',lease_until=?,lease_token=?,attempts=attempts+1,updated_at=CURRENT_TIMESTAMP
    WHERE id=(SELECT id FROM ai_run WHERE (status='queued' OR (status='running' AND lease_until<?)) AND attempts<5 ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING *`).get(now + 300_000, token, now) as RunRow | undefined;
}
export const PUBLIC_RUN_COLUMNS = 'id,kind,status,progress,error,artifact_id,created_at';
export async function ownedRun(db: Database, owner: Owner, id: string) {
  return await db.prepare('SELECT * FROM ai_run WHERE id=? AND office_id=? AND user_id=?').get(id, owner.officeId, owner.userId) as RunRow | undefined;
}
export async function ownedPublicRun(db: Database, owner: Owner, id: string) {
  return await db.prepare(`SELECT ${PUBLIC_RUN_COLUMNS} FROM ai_run WHERE id=? AND office_id=? AND user_id=?`).get(id, owner.officeId, owner.userId) as PublicRunRow | undefined;
}
export type PublicRunRow = Pick<RunRow, 'id' | 'kind' | 'status' | 'progress' | 'error' | 'artifact_id' | 'created_at'>;
export function publicRun(row: PublicRunRow) {
  return { id: row.id, kind: row.kind, status: row.status, progress: row.progress, error: row.error, artifactId: row.artifact_id, createdAt: row.created_at };
}
export async function ownedArtifact(db: Transaction, owner: Owner, id: string) {
  const row = await db.prepare('SELECT * FROM ai_artifact WHERE id=? AND office_id=? AND user_id=?').get<ArtifactRow>(id, owner.officeId, owner.userId);
  if (row) {
    const { artifactPolicy, assertPolicyAccess } = await import('./content-policy');
    await assertPolicyAccess(owner.userId, await artifactPolicy(owner, id, db, undefined, row), db);
  }
  return row;
}
/** A drafting job this old died with its process (a deploy, an evicted Durable Object): it reads as failed. */
export const DRAFTING_STALE_MS = 10 * 60_000;
export const DRAFTING_FAILED = 'Não foi possível redigir o documento. Peça à Justisia para tentar de novo.';

/** Whether the drafting model is still writing the document, or failed to. Null once it is ready. */
export function draftingState(row: Pick<ArtifactRow, 'drafting' | 'drafting_error' | 'drafting_started_at'>, now = Date.now()) {
  if (!row.drafting) return { drafting: null, draftingError: null };
  const started = row.drafting_started_at ? new Date(row.drafting_started_at).getTime() : now;
  if (row.drafting === 'running' && now - started < DRAFTING_STALE_MS) return { drafting: 'running' as const, draftingError: null };
  return { drafting: 'failed' as const, draftingError: row.drafting === 'failed' && row.drafting_error ? row.drafting_error : DRAFTING_FAILED };
}

export function publicArtifact(row: ArtifactRow) {
  return { id: row.id, title: row.title, content: row.content, version: row.version, status: row.status, references: JSON.parse(row.source_refs), validationIssues: JSON.parse(row.validation_issues),
    kind: row.kind, conversationId: row.conversation_id, includeOfficeHeader: Boolean(row.include_office_header), includeOfficeTemplate: row.include_office_template ?? true, ...draftingState(row) };
}
