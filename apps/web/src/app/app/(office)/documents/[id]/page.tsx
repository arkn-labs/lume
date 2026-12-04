import { officePage } from '@/components/lume/canvas-leaf';
import type { Metadata } from "next";
import { notFound } from 'next/navigation';
import { DocumentWorkspace } from "@/components/document/document-workspace";
import { PageFrame } from '@/components/document/page-frame';
import { requireWorkspace } from '@/lib/session';
import { workspaceContext } from '@/lib/application/context';
import { database } from '@/lib/database';
import { artifactCaseId } from '@/lib/case-artifacts';
import { getArtifact } from '@/lib/application/artifacts-service';

export const metadata: Metadata = { title: "Documento" };

async function DocumentPage({ params }: PageProps<"/app/documents/[id]">) {
  const { id } = await params;
  const workspace = await requireWorkspace();
  // Only load full artifact content when it is an HTML page; normal documents fetch their own content in the editor.
  const row = await database.prepare('SELECT kind FROM ai_artifact WHERE id=? AND office_id=? AND user_id=?')
    .get<{ kind: string }>(id, workspace.office.officeId, workspace.user.id);
  if (!row) notFound();
  if (row.kind === 'page') {
    const { artifact } = await getArtifact(workspaceContext(workspace), { artifactId: id });
    return <PageFrame title={artifact.title} html={artifact.content} version={artifact.version} />;
  }
  const artifactCase = await artifactCaseId({ userId: workspace.user.id, officeId: workspace.office.officeId }, id);
  return <DocumentWorkspace resource={{ kind: 'artifact', id }} artifactCase={artifactCase} />;
}

export default officePage('/app/documents/[id]', DocumentPage);
