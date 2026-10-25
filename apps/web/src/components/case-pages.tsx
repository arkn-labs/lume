'use client';

import { useState, type FormEvent } from 'react';
import { invalidateWorkspaceData, queryErrorMessage, useWorkspaceQuery } from '@/lib/query/workspace-query';
import { File, FileText, Image as ImageIcon, Plus } from 'lucide-react';
import { ItemCard, ItemGrid } from './casos/item-card';
import { pageLines } from './casos/case-items';
import { documentMeta, isImage } from './casos/labels';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { useLumeWorkspace } from './lume/workspace-context';
import { documentHref } from '@/lib/document-ref';
import type { CasePage } from '@/lib/case-pages/contracts';
import type { VaultDocument } from '@/lib/vault';

/** The preview is the page's text flattened, so it may open with the title the card already shows. */
const withoutTitle = (preview: string, title: string) => preview.trimStart().startsWith(title) ? preview.trimStart().slice(title.length) : preview;

export function CasePages({ caseId, folderId, documents }: { caseId: string; folderId: string | null; documents?: VaultDocument[] }) {
  const { navigate } = useLumeWorkspace();
  const [actionError, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const api = `/api/cases/${encodeURIComponent(caseId)}/pages`;
  const list = useWorkspaceQuery<{ pages: Omit<CasePage, 'content'>[] }>(['case-pages', caseId, folderId], `${api}${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ''}`, { keepPrevious: false });
  const pages = list.data?.pages ?? null;
  const error = actionError || (!pages && list.error ? queryErrorMessage(list.error, 'Não foi possível abrir as páginas.') : '');
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folderId, title, content: '' }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Não foi possível criar a página.');
      await navigate(documentHref({ kind: 'case-page', caseId, id: body.page.id }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível criar a página.'); }
    finally { setBusy(false); }
  }
  return <section aria-label="Páginas do caso" className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-3 py-3"><h2 className={documents ? 'sr-only' : 'text-[17px] tracking-[-0.01em]'}>{documents ? 'Páginas e arquivos' : 'Páginas'}</h2><Button className="ml-auto" onClick={() => setCreating(value => !value)}><Plus aria-hidden="true" />Nova página</Button></div>
    {creating && <form onSubmit={create} className="grid gap-3 border-b py-4"><Label htmlFor="case-page-title">Nome da página</Label><Input id="case-page-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required autoFocus /><p className="text-sm text-muted-foreground">Compartilhada com quem tem acesso a esta pasta do caso.</p><Button className="justify-self-start" disabled={busy || !title.trim()}>{busy ? 'Criando…' : 'Criar página'}</Button></form>}
    {error && <div role="alert" className="py-4 text-sm text-destructive">{error}<Button variant="ghost" onClick={() => { setError(''); invalidateWorkspaceData(); }}>Tentar novamente</Button></div>}
    {!pages && !error && <p role="status" className="py-4 text-sm text-muted-foreground">Carregando páginas…</p>}
    {pages?.length === 0 && !documents?.length && <p className="py-8 text-sm text-muted-foreground">{documents ? 'Nenhuma página ou arquivo nesta pasta.' : 'Nenhuma página nesta pasta. Crie a primeira para trabalhar com os participantes.'}</p>}
    {(pages?.length || documents?.length) ? <ItemGrid label={documents ? 'Páginas e arquivos' : 'Lista de páginas'}>
      {pages?.map(page => <ItemCard key={page.id} title={page.title} icon={FileText} preview={{ kind: 'page', lines: pageLines(withoutTitle(page.preview ?? '', page.title), page.title) }}
        meta={`Página · Versão ${page.version} · ${new Date(page.updatedAt).toLocaleDateString('pt-BR')}`}
        action={{ kind: 'route', href: documentHref({ kind: 'case-page', caseId, id: page.id }) }} />)}
      {documents?.map(file => <ItemCard key={file.id} title={file.name} icon={isImage(file) ? ImageIcon : File} preview={{ kind: isImage(file) ? 'images' : 'paper' }}
        meta={documentMeta(file)} alert={file.status === 'failed'} action={{ kind: 'route', href: `/app/vault/files/${encodeURIComponent(file.id)}` }} />)}
    </ItemGrid> : null}
  </section>;
}
