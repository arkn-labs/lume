import { makeZip } from 'client-zip';
import { apiError, apiWorkspace } from '@/lib/workspace-api';
import { officeExportEntries } from '@/lib/office-export';
import { database } from '@/lib/database';
import { recordAudit } from '@/lib/office-audit/record';
import { auditRequestFrom } from '@/lib/office-audit/request';

export const runtime = 'nodejs';

/** Streams the office's data and Cofre originals as a ZIP; nothing is assembled in memory or storage. */
export async function GET(request: Request) {
  try {
    const { office, user, session } = await apiWorkspace(request);
    // The export exists to be audited: without its line in the trail, it does not start.
    await recordAudit(database, { officeId: office.officeId, action: 'office.exported', actorKind: 'owner', actorUserId: user.id,
      sessionId: session.id ?? null, request: auditRequestFrom(request.headers) });
    const day = new Date().toISOString().slice(0, 10);
    return new Response(makeZip(officeExportEntries({ officeId: office.officeId, userId: user.id })), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="tensor-jud-exportacao-${day}.zip"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) { return apiError(error); }
}
