import { officePage } from '@/components/lume/canvas-leaf';
import type { Metadata } from "next";
import { DocumentWorkspace } from "@/components/document/document-workspace";
import { requireWorkspace } from '@/lib/session';
import { workspaceContext } from '@/lib/application/context';
import { authorizedCanvasResource } from '@/lib/canvas-resources';
import { CanvasResource } from '@/components/lume/workspace-context';
import { artifactCaseId } from '@/lib/case-artifacts';
import { CapabilityError } from '@/lib/capabilities/errors';
import { notFound } from 'next/navigation';
import { getArtifact } from '@/lib/application/artifacts-service';
import { PageFrame } from '@/components/document/page-frame';

export const metadata: Metadata = { title: "Documento" };

async function DocumentPage({ params }: PageProps<"/app/documents/[id]">) {
  const { id } = await params;
  const workspace = await requireWorkspace();
  const resource = await authorizedCanvasResource(workspaceContext(workspace), `/app/documents/${encodeURIComponent(id)}`).catch(error => {
    if (error instanceof CapabilityError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  // A page runs in its own isolated frame instead of the text editor.
  const { artifact } = await getArtifact(workspaceContext(workspace), { artifactId: id });
  if (artifact.kind === 'page') return <><CanvasResource resource={resource} /><PageFrame title={artifact.title} html={artifact.content} version={artifact.version} /></>;
  const artifactCase = await artifactCaseId({ userId: workspace.user.id, officeId: workspace.office.officeId }, id);
  return <><CanvasResource resource={resource} /><DocumentWorkspace resource={{ kind: 'artifact', id }} artifactCase={artifactCase} /></>;
}

export default officePage('/app/documents/[id]', DocumentPage);
