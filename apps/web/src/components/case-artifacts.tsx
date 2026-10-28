'use client';

import { useRef, useState } from 'react';
import { FileIcon, FileTextIcon } from '@/components/ui/icons';
import { Button } from './ui/button';
import { DropdownMenuItem } from './ui/dropdown-menu';
import { CanvasRow } from './canvas/canvas-page';
import { ItemCard, ItemGrid, ItemMenu } from './casos/item-card';
import { ViewToggle, type ItemView } from './casos/view-toggle';
import { ago } from './casos/labels';
import type { CaseArtifact } from '@/lib/case-artifacts';
import { SaveForm } from './agent-artifacts-panel';
import { DeleteArtifactDialog } from './document/delete-artifact-dialog';
import { PublishDocument } from './document/publish-document';
import { invalidateWorkspaceData, queryErrorMessage, useWorkspaceQuery } from '@/lib/query/workspace-query';

const meta = (item: CaseArtifact) => item.place === 'case-page'
  ? `No caso · Versão ${item.version} · ${ago(item.updatedAt)}`
  : `${item.place === 'private' ? (item.released ? 'Só você · Liberado no caso' : 'Só você') : 'No Cofre'} · Versão ${item.version} · ${ago(item.updatedAt)}`;

/** The documents the Lume made for this case: a list or cards, nothing else around them. */
export function CaseArtifacts({ caseId }: { caseId: string }) {
  const artifacts = useWorkspaceQuery<{ artifacts: CaseArtifact[] }>(['case-artifacts', caseId], `/api/vault/cases/${encodeURIComponent(caseId)}/artifacts`, { keepPrevious: false });
  const items = artifacts.data?.artifacts ?? null;
  const error = !items && artifacts.error ? queryErrorMessage(artifacts.error, 'Não foi possível carregar os artefatos deste caso.') : '';
  const [view, setView] = useState<ItemView>('grid');
  const [saving, setSaving] = useState<CaseArtifact | null>(null);
  const [saved, setSaved] = useState('');
  const [deleting, setDeleting] = useState<CaseArtifact | null>(null);
  const [releasing, setReleasing] = useState<CaseArtifact | null>(null);
  const deletingTrigger = useRef<HTMLElement | null>(null);
  const saveItem = (item: CaseArtifact) => item.place === 'private' && item.conversationId
    ? <DropdownMenuItem onSelect={() => { setSaved(''); setSaving(item); }}>Salvar no Cofre</DropdownMenuItem> : null;
  const menuFor = (item: CaseArtifact) => {
    const save = saveItem(item);
    const release = item.place === 'private'
      ? <DropdownMenuItem onSelect={() => setReleasing(item)}>Liberar para o caso</DropdownMenuItem> : null;
    const remove = item.place === 'private'
      ? <DropdownMenuItem variant="destructive" onSelect={() => { deletingTrigger.current = [...document.querySelectorAll<HTMLElement>('button')].find(button => button.getAttribute('aria-label') === `Mais opções de ${item.title}`) ?? null; setDeleting(item); }}>Excluir</DropdownMenuItem> : null;
    if (!save && !release && !remove) return undefined;
    return <ItemMenu label={`Mais opções de ${item.title}`}>{save}{release}{remove}</ItemMenu>;
  };
  return <section aria-label="Artefatos do caso" className="min-w-0">
    <div className="flex justify-end py-3"><ViewToggle view={view} onChange={setView} /></div>
    {saved && <p role="status" className="pb-3 text-sm">{saved}</p>}
    {saving?.conversationId && <div className="mb-4"><SaveForm conversationId={saving.conversationId} initialCaseId={caseId}
      source={{ kind: 'document', id: saving.id, version: Number(saving.version) }} onCancel={() => setSaving(null)}
      onSaved={copy => { setSaving(null); setSaved(`${copy.name} foi salvo em ${copy.place}.`); }} /></div>}
    {error ? <div className="flex flex-wrap items-center gap-3 py-4"><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="outline" onClick={invalidateWorkspaceData}>Tentar novamente</Button></div>
      : items === null ? <p role="status" className="py-4 text-sm text-muted-foreground">Carregando artefatos…</p>
      : items.length === 0 ? <p className="py-8 text-sm text-muted-foreground">Nenhum artefato neste caso ainda.</p>
      : view === 'grid' ? <ItemGrid label="Artefatos do caso">{items.map(item => {
        const menu = menuFor(item);
        return <ItemCard key={`${item.place}:${item.id}`} title={item.title} icon={item.place === 'private' ? FileTextIcon : FileIcon} preview={{ kind: 'paper' }} lume
          meta={<span suppressHydrationWarning>{meta(item)}</span>} action={{ kind: 'route', href: item.href }}
          menu={menu} />;
      })}</ItemGrid>
      : <div role="list" aria-label="Artefatos do caso">{items.map(item => <div role="listitem" key={`${item.place}:${item.id}`} className="flex min-w-0 items-center gap-1">
        <CanvasRow className="min-w-0 flex-1" icon={item.place === 'private' ? <FileTextIcon /> : <FileIcon />} title={item.title} href={item.href}
          detail={<span suppressHydrationWarning>{meta(item)}</span>} />
        {menuFor(item)}
      </div>)}</div>}
    {releasing && <PublishDocument artifactId={releasing.id} fixedCaseId={caseId} open showTrigger={false}
      onOpenChange={next => { if (!next) setReleasing(null); }}
      onPublished={() => { setReleasing(null); invalidateWorkspaceData(); }} />}
    {deleting && <DeleteArtifactDialog artifactId={deleting.id} version={Number(deleting.version)} open
      onOpenChange={next => { if (!next) setDeleting(null); }} onDeleted={() => setDeleting(null)} returnFocusTo={deletingTrigger} />}
  </section>;
}
