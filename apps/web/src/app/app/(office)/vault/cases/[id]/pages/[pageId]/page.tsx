import { officePage } from '@/components/lume/canvas-leaf';
import { notFound } from 'next/navigation';
import { requireWorkspace } from '@/lib/session';
import { workspaceContext } from '@/lib/application/context';
import { authorizedCanvasResource } from '@/lib/canvas-resources';
import { CapabilityError } from '@/lib/capabilities/errors';
import { DocumentWorkspace } from '@/components/document/document-workspace';
import { CanvasResource } from '@/components/lume/workspace-context';
import { documentHref } from '@k5/contracts/document-ref';

export const metadata = { title: 'Nota do caso' };
async function CasePage({ params }: { params: Promise<{ id: string; pageId: string }> }) {
  const { id: caseId, pageId: id } = await params;
  const document = { kind: 'case-page' as const, caseId, id };
  const resource = await authorizedCanvasResource(workspaceContext(await requireWorkspace()), documentHref(document)).catch(error => {
    if (error instanceof CapabilityError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  return <><CanvasResource resource={resource} /><DocumentWorkspace resource={document} /></>;
}

export default officePage('/app/vault/cases/[id]/pages/[pageId]', CasePage);
