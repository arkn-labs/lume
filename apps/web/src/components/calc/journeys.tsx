'use client';

import { useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Failure, ReferenceSelect } from '@/components/honorarios/fields';
import { calculationShape, type CalculationKind, type SavedCalculation } from '@/lib/calc/contracts';
import { draft, importedDocument, reviewedImport, linkedDocument, schemaAtPath, type CalcDraft, type CalcImport } from '@/lib/calc/journey-contracts';
import { calcCall } from './client';
import { familyLabels } from './family-labels';
import { SchemaFields } from './schema-fields';


export function journeyCall<T>(operation: string, input: unknown, schema: z.ZodType<T>, signal?: AbortSignal) { return calcCall('journey', { operation, input }, schema, signal); }
export function CalcJourneys({ kind, initialDraft, capture, apply }: { kind: CalculationKind; initialDraft?: CalcDraft; capture: () => { title: string; snapshot: Record<string, unknown> }; apply: (fields: z.infer<typeof reviewedImport>['suggestions'], reviewId: string) => void }) {
  const schema = calculationShape.options.find(option => option.shape.kind.value === kind)!;
  const jsonSchema = z.toJSONSchema(schema, { io: 'input' });
  const [currentDraft, setDraft] = useState(initialDraft);
  const [source, setSource] = useState<CalcImport | null>(null);
  const [accepted, setAccepted] = useState<Record<number, string>>({});
  const [error, setError] = useState(''), [status, setStatus] = useState(''), [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setError(''); setStatus('');
    try { const state = capture(); const value = await journeyCall('draft-save', { ...state, kind, id: currentDraft?.id, expectedRevision: currentDraft?.revision ?? 0 }, draft); setDraft(value); setStatus(`Rascunho privado salvo · revisão ${value.revision}.`); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o rascunho.'); }
    finally { setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true); setError(''); setStatus(''); setSource(null); setAccepted({});
    try {
      const body = new FormData(); body.set('kind', kind); body.set('file', file);
      const response = await fetch('/api/calc/import', { method: 'POST', body });
      const result: unknown = await response.json();
      if (!response.ok) { const failure = z.object({ error: z.string() }).parse(result); throw new Error(failure.error); }
      setSource(importedDocument.parse(result));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível extrair os dados.'); }
    finally { setBusy(false); }
  }
  async function review() {
    if (!source) return;
    setBusy(true); setError('');
    try {
      const value = await journeyCall('review', { importId: source.id, accepted: Object.entries(accepted).map(([candidate, valueJson]) => ({ candidate: Number(candidate), valueJson })) }, reviewedImport);
      apply(value.suggestions, value.provenance.reviewId); setSource(null); setStatus('Campos revisados aplicados. Confira os parâmetros e calcule antes de salvar uma versão.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Confira os valores selecionados.'); }
    finally { setBusy(false); }
  }
  return <section aria-label="Rascunhos e importação" className="grid min-w-0 gap-3 rounded-lg border border-border p-4">
    <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" className="max-md:h-11" disabled={busy} onClick={() => void save()}>Salvar rascunho</Button><Field label="Importar documento para revisão">{id => <Input id={id} type="file" disabled={busy} accept=".pdf,.docx,.xlsx,.csv,.txt,.json,.png,.jpg,.jpeg,.webp" onChange={event => void upload(event.target.files?.[0])} />}</Field></div>
    <p className="text-xs text-muted-foreground">Rascunhos aceitam campos incompletos. Documentos de até 15 MB: a extração por IA usa os serviços e créditos do Lume; JSON é lido diretamente. Nenhum valor é calculado pela IA.</p>
    {busy && <p role="status" className="text-sm text-muted-foreground">Processando…</p>}{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}<Failure message={error} />
    {source && <div className="grid min-w-0 gap-4"><h3 className="text-sm font-medium">Revisar dados de {source.filename}</h3><p className="break-all text-xs text-muted-foreground">Origem identificada · SHA-256 {source.sha256}</p>
      {source.suggestions.length === 0 && <p className="text-sm text-muted-foreground">Nenhum campo com origem verificável. Preencha os parâmetros pelo documento.</p>}
      {source.suggestions.map((item, i) => <div key={i} className="grid min-w-0 gap-2 border-b border-border pb-3"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={i in accepted} disabled={busy} onChange={event => setAccepted(current => { const next = { ...current }; if (event.target.checked) next[i] = item.valueJson; else delete next[i]; return next; })} />{item.path.split('.').map(part => familyLabels[part as keyof typeof familyLabels] ?? part).join(' › ')}</label><p className="break-words text-xs text-muted-foreground">{item.reference} · “{item.quote}”</p><fieldset disabled={busy || !(i in accepted)}><SchemaFields schema={schemaAtPath(jsonSchema, item.path)!} path={item.path} label={`Valor documentado ${i + 1}`} value={JSON.parse(accepted[i] ?? item.valueJson) as unknown} onChange={value => setAccepted(current => ({ ...current, [i]: JSON.stringify(value) }))} /></fieldset></div>)}
      {source.missing.length > 0 && <p className="text-sm text-muted-foreground">Campos faltantes: {source.missing.map(field => familyLabels[field as keyof typeof familyLabels] ?? field).join(', ')}.</p>}{source.notes.map((note, i) => <p key={i} className="text-xs text-muted-foreground">{note}</p>)}
      <Button type="button" disabled={busy || Object.keys(accepted).length === 0} className="justify-self-start max-md:h-11" onClick={() => void review()}>Aplicar campos revisados</Button>
    </div>}
  </section>;
}

export function CalcDocuments({ value }: { value: SavedCalculation }) {
  const [caseId, setCaseId] = useState(value.caseId ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [created, setCreated] = useState<z.infer<typeof linkedDocument>[]>([]);
  const [keys] = useState(() => ({ private: crypto.randomUUID(), case: new Map<string, string>() }));
  async function create(destination: 'private' | 'case') {
    setBusy(true); setError('');
    try {
      let key = keys.private;
      if (destination === 'case') { key = keys.case.get(caseId) ?? crypto.randomUUID(); keys.case.set(caseId, key); }
      const document = await journeyCall('document', { id: value.id, version: value.version, destination, caseId: destination === 'case' ? caseId : undefined, idempotencyKey: key }, linkedDocument);
      setCreated(current => current.some(item => item.id === document.id) ? current : [...current, document]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível criar o documento.'); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-3" aria-label="Documentos desta versão"><h3 className="text-sm font-medium">Documentos da versão {value.version}</h3><p className="text-xs text-muted-foreground">A memória exibida será copiada com identificação desta versão. Compartilhar cria uma página visível aos participantes autorizados do caso selecionado.</p>
    <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} className="max-md:h-11" onClick={() => void create('private')}>Gerar documento privado</Button></div><div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"><ReferenceSelect kind="cases" optional value={caseId} onChange={setCaseId} /><Button variant="outline" disabled={busy || !caseId} className="max-md:h-11" onClick={() => void create('case')}>Compartilhar memória neste caso</Button></div><Failure message={error} />
    {created.map(item => <Link key={item.id} href={item.href} className="min-h-11 break-words py-2 text-sm underline underline-offset-4">{item.kind === 'artifact' ? 'Abrir documento privado' : 'Abrir memória compartilhada'} · cálculo versão {item.calculationVersion}</Link>)}
  </section>;
}
