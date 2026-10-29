'use client';

import { useRef, useState, type ReactNode } from 'react';
import { DropdownMenuItem } from './ui/dropdown-menu';
import { ItemMenu } from './casos/item-card';
import type { CaseArtifact } from '@/lib/case-artifacts';
import { SaveForm } from './agent-artifacts-panel';
import { DeleteArtifactDialog } from './document/delete-artifact-dialog';
import { PublishDocument } from './document/publish-document';
import { invalidateWorkspaceAreas, queryErrorMessage, useWorkspaceQuery } from '@/lib/query/workspace-query';

/** Where a Lume document of the case lives, in the words of its second line. */
export function artifactPlace(item: CaseArtifact) {
  if (item.place === 'case-page') return 'no caso';
  if (item.place === 'vault') return 'no Cofre';
  return item.released ? 'só você · liberado no caso' : 'só você';
}

/** The Lume's documents for this case: the person's private ones, the copies released to the case and those saved in the Cofre. */
export function useCaseArtifacts(caseId: string) {
  const artifacts = useWorkspaceQuery<{ artifacts: CaseArtifact[] }>(['case-artifacts', caseId], `/api/vault/cases/${encodeURIComponent(caseId)}/artifacts`, { keepPrevious: false });
  const items = artifacts.data?.artifacts ?? null;
  const error = !items && artifacts.error ? queryErrorMessage(artifacts.error, 'Não foi possível carregar os documentos do Lume deste caso.') : '';
  return { items, error };
}

/**
 * The "•••" of a Lume document (Salvar no Cofre, Liberar para o caso, Excluir) and the dialogs and
 * notices those open. `menuFor` is undefined for a document with nothing to do; `overlays` goes once
 * on the page, `notice` above the list.
 */
export function useArtifactMenus(caseId: string): { menuFor: (item: CaseArtifact) => ReactNode | undefined; overlays: ReactNode; notice: ReactNode } {
  const [saving, setSaving] = useState<CaseArtifact | null>(null);
  const [saved, setSaved] = useState('');
  const [deleting, setDeleting] = useState<CaseArtifact | null>(null);
  const [releasing, setReleasing] = useState<CaseArtifact | null>(null);
  const deletingTrigger = useRef<HTMLElement | null>(null);
  const label = (item: CaseArtifact) => `Mais opções de ${item.title}`;
  const menuFor = (item: CaseArtifact) => {
    if (item.place !== 'private') return undefined;
    return <ItemMenu label={label(item)}>
      {item.conversationId && <DropdownMenuItem onSelect={() => { setSaved(''); setSaving(item); }}>Salvar no Cofre</DropdownMenuItem>}
      <DropdownMenuItem onSelect={() => setReleasing(item)}>Liberar para o caso</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => {
        deletingTrigger.current = [...document.querySelectorAll<HTMLElement>('button')].find(button => button.getAttribute('aria-label') === label(item)) ?? null;
        setDeleting(item);
      }}>Excluir</DropdownMenuItem>
    </ItemMenu>;
  };
  const notice = <>
    {saved && <p role="status" className="pb-3 text-sm">{saved}</p>}
    {saving?.conversationId && <div className="mb-4"><SaveForm conversationId={saving.conversationId} initialCaseId={caseId}
      source={{ kind: 'document', id: saving.id, version: Number(saving.version) }} onCancel={() => setSaving(null)}
      onSaved={copy => { setSaving(null); setSaved(`${copy.name} foi salvo em ${copy.place}.`); }} /></div>}
  </>;
  const overlays = <>
    {releasing && <PublishDocument artifactId={releasing.id} fixedCaseId={caseId} open showTrigger={false}
      onOpenChange={next => { if (!next) setReleasing(null); }}
      onPublished={() => { setReleasing(null); invalidateWorkspaceAreas(['collaboration', 'documents']); }} />}
    {deleting && <DeleteArtifactDialog artifactId={deleting.id} version={Number(deleting.version)} open
      onOpenChange={next => { if (!next) setDeleting(null); }} onDeleted={() => setDeleting(null)} returnFocusTo={deletingTrigger} />}
  </>;
  return { menuFor, overlays, notice };
}
