'use client';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { StatusText } from '@/components/canvas/canvas-controls';
import { controlClass, Failure } from '@/components/honorarios/fields';
import { portalMutation, useAction } from './client';

/** A case linked to the client (`crm_client_case`): the only cases a portal item may point to. */
export type PortalCase = { id: string; name: string };

/** The case a form starts on: the one asked for when the client has it, or none. */
export const knownCase = (cases: PortalCase[], caseId: string | null | undefined) => caseId && cases.some(item => item.id === caseId) ? caseId : '';

/** "Caso" with "Sem caso" first, limited to the client's cases. Hidden while the client has none. */
export function CaseSelect({ id, cases, value, disabled, onChange, empty = 'Sem caso' }: { id: string; cases: PortalCase[]; value: string; disabled?: boolean; onChange: (value: string) => void; empty?: string }) {
  return <select id={id} className={controlClass} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
    {empty && <option value="">{empty}</option>}
    {cases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select>;
}

/** The server's stale-version message, said as what happened: the list was reloaded. */
export function staleAware(error: unknown, reload: () => void): never {
  if (error instanceof Error && /mudou\. Atualize a página/.test(error.message)) {
    reload();
    throw new Error('O pedido mudou enquanto você revisava. A lista foi atualizada; confira e tente de novo.');
  }
  throw error;
}

/**
 * "Salvar no Cofre" for a file the client sent: a copy goes into one of the client's cases. With one
 * case it saves at once; with more it asks which, starting on `defaultCaseId`. Saving twice returns
 * the same document, so the result is safe to show again.
 */
export function SaveToVault({ clientId, fileId, fileName, cases, defaultCaseId }: { clientId: string; fileId: string; fileName: string; cases: PortalCase[]; defaultCaseId?: string | null }) {
  const [choosing, setChoosing] = useState(false);
  const [caseId, setCaseId] = useState(knownCase(cases, defaultCaseId) || cases[0]?.id || '');
  const [saved, setSaved] = useState<{ id: string; caseName: string } | null>(null);
  const action = useAction();
  const selectId = useId();
  const result = useRef<HTMLAnchorElement>(null);

  async function save(target: string) {
    const ok = await action.run(async () => {
      const body = await portalMutation('save-to-vault', { clientId, fileId, caseId: target }) as { document?: { id: string; caseName?: string | null } };
      if (!body.document) throw new Error('Não foi possível salvar no Cofre.');
      setSaved({ id: body.document.id, caseName: body.document.caseName ?? cases.find(item => item.id === target)?.name ?? '' });
      setChoosing(false);
    });
    if (ok) requestAnimationFrame(() => result.current?.focus());
  }

  if (saved) return <span className="inline-flex min-h-9 flex-wrap items-center gap-x-2 text-[13px]">
    <StatusText tone="success" className="font-medium">Salvo no Cofre</StatusText>
    <Link ref={result} href={`/app/vault/files/${encodeURIComponent(saved.id)}`} className="rounded-sm underline decoration-border-strong underline-offset-4 outline-none hover:decoration-current focus-visible:ring-2 focus-visible:ring-ring max-md:inline-flex max-md:min-h-11 max-md:items-center">
      {saved.caseName ? `Abrir em ${saved.caseName}` : 'Abrir'}
    </Link>
  </span>;
  if (!cases.length) return <span className="inline-flex min-h-9 items-center text-[13px] text-muted-foreground">Ligue um caso ao cliente para salvar no Cofre</span>;
  if (!choosing) return <span className="inline-flex flex-col gap-1">
    <Button variant="ghost" size="sm" disabled={action.pending} aria-label={`Salvar ${fileName} no Cofre`}
      onClick={() => cases.length === 1 ? void save(cases[0].id) : setChoosing(true)}>{action.pending ? 'Salvando…' : 'Salvar no Cofre'}</Button>
    <Failure message={action.error} />
  </span>;
  return <span className="flex w-full flex-col gap-2 py-1 sm:max-w-md">
    <label htmlFor={selectId} className="text-xs text-muted-foreground">Salvar {fileName} no caso</label>
    <CaseSelect id={selectId} cases={cases} value={caseId} empty="" disabled={action.pending} onChange={setCaseId} />
    <span className="flex flex-wrap gap-2">
      <Button size="sm" disabled={action.pending || !caseId} onClick={() => void save(caseId)}>{action.pending ? 'Salvando…' : 'Salvar no Cofre'}</Button>
      <Button size="sm" variant="ghost" disabled={action.pending} onClick={() => setChoosing(false)}>Cancelar</Button>
    </span>
    <Failure message={action.error} />
  </span>;
}
