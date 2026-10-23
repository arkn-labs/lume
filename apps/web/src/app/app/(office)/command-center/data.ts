import 'server-only';
import { database } from '@/lib/database';
import { captureOperationalError } from '@/lib/observability/report';
import type { LumeWork } from '@/components/inicio/types';

const LUME_WORK = 3;

const doneVerb = { draft: 'Redigiu a minuta', chronology: 'Montou a cronologia', document: 'Escreveu o documento' } as const;

/**
 * What the Lume wrote for this person since yesterday: documents from its runs and the ones it
 * created in a chat. Documents the person created by hand are theirs, not the Lume's.
 */
export async function lumeWork(officeId: string, userId: string): Promise<LumeWork[] | null> {
  try {
    const rows = await database.prepare(`SELECT id, kind, title, created_at AS "createdAt" FROM ai_artifact
      WHERE office_id=? AND user_id=? AND (run_id IS NOT NULL OR created_by_agent) AND created_at > now() - interval '2 days'
      ORDER BY created_at DESC, id LIMIT ?`).all<{ id: string; kind: keyof typeof doneVerb; title: string; createdAt: string }>(officeId, userId, LUME_WORK);
    return rows.map((row) => ({ id: row.id, text: `${doneVerb[row.kind] ?? doneVerb.document} ${row.title}`, at: row.createdAt }));
  } catch (error) {
    captureOperationalError(error, 'inicio.lume_work');
    return null;
  }
}
