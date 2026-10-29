'use client';

import { useState } from 'react';
import { invalidateWorkspaceData, queryErrorMessage, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { CircleNotchIcon, FileTextIcon, PlusIcon } from '@/components/ui/icons';
import { ItemCard, ItemGrid } from './casos/item-card';
import { pageLines } from './casos/case-items';
import { ago } from './casos/labels';
import { Button } from './ui/button';
import { Hint } from './ui/tooltip';
import type { ItemView } from './ui/view-toggle';
import { DriveRow } from './casos/drive-items';
import { useLumeWorkspace } from './lume/workspace-context';
import { documentHref } from '@/lib/document-ref';
import { NEW_NOTE_TITLE, type CasePage } from '@/lib/case-pages/contracts';

/** The preview is the note's text flattened, so it may open with the title the card already shows. */
const withoutTitle = (preview: string, title: string) => preview.trimStart().startsWith(title) ? preview.trimStart().slice(title.length) : preview;

export type CaseNote = Omit<CasePage, 'content'>;

/** The case's notes, read through the workspace cache the overview shares. */
export function useCaseNotes(caseId: string, folderId: string | null) {
  const list = useWorkspaceQuery<{ pages: CaseNote[] }>(['case-pages', caseId, folderId], `/api/cases/${encodeURIComponent(caseId)}/pages${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ''}`, { keepPrevious: false });
  return { notes: list.data?.pages ?? null, error: list.error };
}

/** "Adicionar" makes an untitled note and opens it; the title is written in the note itself. */
export function AddNote({ caseId, folderId, onError, compact = false }: { caseId: string; folderId: string | null; onError: (message: string) => void; compact?: boolean }) {
  const { navigate } = useLumeWorkspace();
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true); onError('');
    try {
      const response = await fetch(`/api/cases/${encodeURIComponent(caseId)}/pages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folderId, title: NEW_NOTE_TITLE, content: '' }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? 'Não foi possível criar a nota.');
      invalidateWorkspaceData();
      await navigate(documentHref({ kind: 'case-page', caseId, id: body.page.id }));
    } catch (cause) { onError(cause instanceof Error ? cause.message : 'Não foi possível criar a nota.'); }
    finally { setBusy(false); }
  }
  const icon = busy ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <PlusIcon aria-hidden="true" />;
  if (compact) return <Hint label={busy ? 'Criando a nota…' : 'Nova nota'}><Button variant="ghost" size="icon-lg" aria-label="Nova nota" onClick={() => void create()} disabled={busy}>{icon}</Button></Hint>;
  return <Button onClick={() => void create()} disabled={busy}>{icon}{busy ? 'Criando…' : 'Adicionar'}</Button>;
}

export function NoteCard({ caseId, note }: { caseId: string; note: CaseNote }) {
  return <ItemCard title={note.title} icon={FileTextIcon} preview={{ kind: 'page', lines: pageLines(withoutTitle(note.preview ?? '', note.title), note.title) }}
    meta={<span suppressHydrationWarning>{`Nota · atualizada ${ago(note.updatedAt)}`}</span>}
    action={{ kind: 'route', href: documentHref({ kind: 'case-page', caseId, id: note.id }) }} />;
}

/** Notas: the case's texts as cards (the default) or rows, narrowed by the toolbar's search. */
export function CasePages({ caseId, folderId, view, filter = '' }: { caseId: string; folderId: string | null; view: ItemView; filter?: string }) {
  const { notes, error: loadError } = useCaseNotes(caseId, folderId);
  const error = !notes && loadError ? queryErrorMessage(loadError, 'Não foi possível abrir as notas.') : '';
  const needle = filter.trim().toLocaleLowerCase('pt-BR');
  const shown = notes?.filter(note => !needle || note.title.toLocaleLowerCase('pt-BR').includes(needle)) ?? null;
  return <section aria-label="Notas do caso" className="min-w-0">
    {error && <div role="alert" className="flex flex-wrap items-center gap-3 py-4 text-sm text-destructive">{error}<Button variant="ghost" onClick={() => invalidateWorkspaceData()}>Tentar novamente</Button></div>}
    {!notes && !error && <p role="status" className="py-4 text-sm text-muted-foreground">Carregando notas…</p>}
    {notes?.length === 0 && <p className="py-8 text-sm text-muted-foreground">Nenhuma nota neste caso ainda.</p>}
    {notes?.length && !shown?.length ? <p className="py-8 text-sm text-muted-foreground">Nenhuma nota com esse nome.</p> : null}
    {shown?.length ? view === 'grid'
      ? <ItemGrid label="Notas do caso">{shown.map(note => <NoteCard key={note.id} caseId={caseId} note={note} />)}</ItemGrid>
      : <div role="list" aria-label="Notas do caso">{shown.map(note => <DriveRow key={note.id} icon={FileTextIcon} title={note.title}
        href={documentHref({ kind: 'case-page', caseId, id: note.id })} detail="Nota" at={note.updatedAt} />)}</div>
      : null}
  </section>;
}
