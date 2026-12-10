'use client';

import { useRef, useState } from 'react';
import { z } from 'zod';
import { viewTitle } from '@/components/canvas/canvas-page';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Field, Failure, ReferenceSelect } from '@/components/honorarios/fields';
import { calculationInput, calculationResult, savedCalculation, calculators, type CalculationKind, type SavedCalculation, type CalculationResult } from '@/lib/calc/contracts';
import { familySchemas } from '@/lib/calc/family-contracts';
import { SchemaFields, emptyValue, registerCalcLabels } from './schema-fields';
import { familyLabels, familyChoices } from './family-labels';
import { CalcBack, calcCall } from './form';
import { CalcResult } from './result';
import { CalcFieldError } from './client';
import { issueFields, issueSummary } from '@/lib/calc/issue-message';
import { useRevealInvalid } from './reveal-invalid';
import { CalcJourneys } from './journeys';
import { applySuggestions, type CalcDraft } from '@/lib/calc/journey-contracts';

registerCalcLabels(familyLabels, familyChoices);
export function CalcFamilyForm({ kind, seed, initialDraft, saved, back }: { kind: CalculationKind; seed?: SavedCalculation; initialDraft?: CalcDraft; saved: (value: SavedCalculation) => void; back: () => void }) {
  const schema = familySchemas.find(schema => schema.shape.kind.value === kind);
  if (!schema) throw new Error('Modalidade não encontrada.');
  const jsonSchema = z.toJSONSchema(schema, { io: 'input' });
  const restored = z.object({ input: z.unknown(), title: z.string(), notes: z.string(), clientId: z.string(), caseId: z.string(), reviewIds: z.array(z.uuid()).default([]) }).safeParse(initialDraft?.snapshot).data;
  const [input, setInput] = useState<unknown>(() => restored?.input ?? seed?.input ?? emptyValue(jsonSchema));
  const [title, setTitle] = useState(restored?.title ?? seed?.title ?? calculators.find(item => item.kind === kind)?.name ?? 'Cálculo');
  const [notes, setNotes] = useState(restored?.notes ?? seed?.notes ?? '');
  const [clientId, setClientId] = useState(restored?.clientId ?? seed?.clientId ?? '');
  const [caseId, setCaseId] = useState(restored?.caseId ?? seed?.caseId ?? '');
  const [reviewIds, setReviewIds] = useState(restored?.reviewIds ?? seed?.provenance.map(item => item.reviewId) ?? []);
  const [result, setResult] = useState<CalculationResult | null>(initialDraft ? null : seed?.result ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useRevealInvalid(form, errors);
  async function submit(save: boolean) {
    if (busy) return;
    setBusy(true); setFailure(''); setErrors({});
    try {
      const parsed = calculationInput.parse(input);
      if (save) {
        const payload = { id: seed?.id || undefined, expectedVersion: seed?.id ? seed.version : 0, title, notes, clientId: clientId || null, caseId: caseId || null, input: parsed, importReviewIds: reviewIds };
        const fingerprint = JSON.stringify(payload);
        if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() };
        saved(await calcCall('save', { ...payload, idempotencyKey: attempt.current.key }, savedCalculation));
      } else setResult(await calcCall('preview', { input: parsed }, calculationResult));
    } catch (error) {
      if (error instanceof CalcFieldError) setErrors(error.fields);
      if (error instanceof z.ZodError) { const refused = issueFields(error.issues); setErrors(refused.fields); setFailure(issueSummary(refused.general, refused.fields)); }
      else setFailure(error instanceof Error ? error.message : 'Não foi possível concluir o cálculo.');
    } finally { setBusy(false); }
  }
  return <div className="grid min-w-0 gap-6"><CalcBack onClick={back} disabled={busy} /><header className="flex flex-col gap-1.5"><h1 className={cn(viewTitle, 'min-w-0 break-words')}>{calculators.find(item => item.kind === kind)?.name ?? title}</h1>{seed?.id && <p className="text-[13px] text-muted-foreground">Versão {seed.version} de {seed.latestVersion}</p>}</header>
    <CalcJourneys kind={kind} initialDraft={initialDraft} capture={() => ({ title, snapshot: { input, title, notes, clientId, caseId, reviewIds, seed: seed?.id ? { id: seed.id, version: seed.version } : null } })} apply={(fields, id) => { const next = applySuggestions(input, fields); setInput(next); setReviewIds(current => [...current, id]); setResult(null); }} />
    <form ref={form} noValidate className="grid min-w-0 gap-6" onSubmit={event => { event.preventDefault(); void submit(false); }}><fieldset disabled={busy} className="grid min-w-0 gap-6">
      <Field label="Título do cálculo">{id => <><Input id={id} className="max-md:h-11" value={title} maxLength={180} aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? `${id}-error` : undefined} onChange={event => setTitle(event.target.value)} />{errors.title && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{errors.title}</p>}</>}</Field>
      <div className="grid gap-4 sm:grid-cols-2"><ReferenceSelect kind="clients" optional value={clientId} onChange={setClientId} /><ReferenceSelect kind="cases" optional value={caseId} onChange={setCaseId} /></div>
      <p className="text-xs text-muted-foreground">Cálculo privado. Vincular um caso não compartilha a memória. Valores e enquadramentos precisam de documentos conferidos.</p>
      <SchemaFields schema={jsonSchema} value={input} onChange={value => { setInput(value); setResult(null); }} errors={errors} />
      <Field label="Observações do cálculo">{id => <><Textarea id={id} value={notes} maxLength={4000} aria-invalid={Boolean(errors.notes)} onChange={event => setNotes(event.target.value)} />{errors.notes && <p role="alert" className="text-xs text-destructive">{errors.notes}</p>}</>}</Field>
    </fieldset><Failure message={failure} /><div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Calculando…' : 'Conferir cálculo'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => void submit(true)}>{seed?.id ? 'Salvar nova versão' : 'Salvar cálculo'}</Button></div></form>
    {result && <CalcResult result={result} />}
  </div>;
}
