import 'server-only';
import { randomUUID } from 'node:crypto';
import { aclReadTransaction } from '@/lib/acl-transaction';
import { assertWorkspaceSession, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import type { Transaction } from '@/lib/database';
import { ApiError } from '@/lib/api-error';
import { assertTermsAccepted, hasAcceptedCurrent } from '@/lib/legal-acceptance';
import { canUseTriageAi, publicationsModuleOpen, readTriageResults } from './repositories/triage';

type TriageState = { enabled: boolean; items: Awaited<ReturnType<typeof readTriageResults>> };

async function authorize(context: WorkspaceContext, caseId: string, db: Transaction) {
  if (context.invocation || context.caseScope) {
    throw new CapabilityError('FORBIDDEN', 'A triagem é privada e está disponível apenas no próprio escritório.');
  }
  await assertWorkspaceSession(context, db);
  const row = await db.prepare(`SELECT c.lume_enabled
    FROM vault_case c JOIN office_member m ON m.office_id=c.office_id AND m.user_id=?
    WHERE c.id=? AND c.office_id=? AND c.deleted_at IS NULL
      AND c.created_by=m.user_id
    FOR SHARE OF c,m`)
    .get<{ lume_enabled: boolean }>(context.userId, caseId, context.officeId);
  if (!row) throw new CapabilityError('NOT_FOUND', 'Caso não encontrado ou triagem indisponível para este usuário.');
  return row;
}

async function read(context: WorkspaceContext, caseId: string, db: Transaction): Promise<TriageState> {
  const { officeId, userId } = context;
  const optIn = await db.prepare('SELECT enabled FROM judicial_triage_opt_in WHERE office_id=? AND case_id=? AND user_id=?')
    .get<{ enabled: boolean }>(officeId, caseId, userId);
  const items = optIn && await canUseTriageAi(db, userId) ? await readTriageResults(db, officeId, caseId, userId) : [];
  return { enabled: optIn?.enabled ?? false, items };
}

export async function getPublicationTriage(context: WorkspaceContext, caseId: string): Promise<TriageState> {
  return aclReadTransaction(async db => {
    const access = await authorize(context, caseId, db);
    if (!access.lume_enabled || !await publicationsModuleOpen(context.officeId, db, context.userId)) {
      return { enabled: false, items: [] };
    }
    return read(context, caseId, db);
  });
}

export async function setPublicationTriage(context: WorkspaceContext, caseId: string, enabled: boolean): Promise<TriageState> {
  return aclReadTransaction(async db => {
    const access = await authorize(context, caseId, db);
    const available = access.lume_enabled && await publicationsModuleOpen(context.officeId, db, context.userId);
    if (enabled && !available) {
      throw new CapabilityError('FORBIDDEN', 'Ative a Justisia no caso e o módulo Publicações para habilitar a triagem.');
    }
    if (enabled) {
      await assertTermsAccepted(db, context.userId);
      if (!await hasAcceptedCurrent(db, context.userId, 'ai_notice')) {
        throw new ApiError(428, 'Leia e aceite o aviso de IA para ativar a triagem automática de publicações.');
      }
    }
    // A repeated PUT changes no generation. Pausing changes it, so neither a response in
    // flight nor a queued job can be published after resuming. Completed, still
    // authorized items remain in the private history.
    await db.prepare(`INSERT INTO judicial_triage_opt_in(office_id,case_id,user_id,generation,enabled)
      VALUES(?,?,?,?,?) ON CONFLICT(office_id,case_id,user_id) DO UPDATE
      SET generation=excluded.generation,enabled=excluded.enabled,updated_at=clock_timestamp()
      WHERE judicial_triage_opt_in.enabled<>excluded.enabled`)
      .run(context.officeId, caseId, context.userId, randomUUID(), enabled);
    return available ? read(context, caseId, db) : { enabled: false, items: [] };
  });
}
