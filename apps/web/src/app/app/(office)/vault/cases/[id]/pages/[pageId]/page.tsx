import { officePage } from '@/components/lume/canvas-leaf';
import { DocumentWorkspace } from '@/components/document/document-workspace';

export const metadata = { title: 'Nota do caso' };
async function CasePage({ params }: { params: Promise<{ id: string; pageId: string }> }) {
  const { id: caseId, pageId: id } = await params;
  return <DocumentWorkspace resource={{ kind: 'case-page', caseId, id }} />;
}

export default officePage('/app/vault/cases/[id]/pages/[pageId]', CasePage);
