'use client';

import { useRouter } from '@/components/lume/canvas-navigation';
import { useId, useState } from 'react';
import { WarningCircleIcon } from '@/components/ui/icons';
import type { ModuleAccess, ModuleGrantRow } from '@/lib/billing/modules';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { DataTable, Field, StatusText } from './canvas/canvas-controls';
import { AdminBlock, AdminBlockHead, AdminFields, adminButton, adminInput, adminQuietAction, adminSelect } from './admin/admin-blocks';

const day = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });
/** The date input's value one month from today, in the office's time zone. */
const inAMonth = () => { const next = new Date(); next.setMonth(next.getMonth() + 1); return next.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }); };

function situation(item: ModuleAccess) {
  if (item.open && item.until) return `${item.source === 'grant' ? 'Cortesia' : 'Pago'} até ${day(item.until)}`;
  if (item.waitingPlan && item.until) return `Pago até ${day(item.until)}, plano vencido`;
  return 'Fechado';
}

/**
 * A client's extra modules for the platform administrator: what is open and until when, a grant of
 * a module until a date with a reason, and the periods bought or granted, where a grant can be ended.
 */
export function PlatformClientModules({ officeId, access, history }: { officeId: string; access: ModuleAccess[]; history: ModuleGrantRow[] }) {
  const router = useRouter();
  const id = useId();
  const labels = Object.fromEntries(access.map(item => [item.module, item.label])) as Record<string, string>;
  const [module, setModule] = useState<string>(access[0]?.module ?? '');
  const [until, setUntil] = useState(inAMonth);
  const [reason, setReason] = useState('');
  // One id per intended grant: a retried submission after a lost response grants once.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ reason?: string; form?: string }>({});
  const [message, setMessage] = useState('');

  async function send(body: Record<string, unknown>, done: string, key: string) {
    setBusy(key); setMessage(''); setErrors({});
    try {
      const response = await fetch(`/api/platform/offices/${officeId}/modules`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível concluir.');
      setMessage(done);
      router.refresh();
      return true;
    } catch (failure) {
      setErrors({ form: failure instanceof Error ? failure.message : 'Não foi possível concluir.' });
      return false;
    } finally { setBusy(null); }
  }

  async function grant(event: React.FormEvent) {
    event.preventDefault();
    if (!reason.trim()) { setErrors({ reason: 'Informe o motivo.' }); return; }
    // The chosen day stays open until it ends in the office's time zone.
    const end = new Date(`${until}T23:59:59-03:00`).toISOString();
    if (await send({ action: 'grant', module, until: end, reason: reason.trim(), requestId }, `${labels[module]} liberado até ${day(end)}.`, 'grant')) {
      setReason(''); setRequestId(crypto.randomUUID());
    }
  }

  return (
    <AdminBlock labelledBy={`${id}-title`}>
      <AdminBlockHead id={`${id}-title`} level={3} title="Módulos extras" sub="Compras mensais do cliente e cortesias. Um módulo pago só abre com o plano em dia; uma cortesia abre de qualquer forma." />
      <ul className="flex flex-col gap-1 text-[13.5px]" aria-label="Situação dos módulos extras">
        {access.map(item => <li key={item.module} className="flex flex-wrap gap-x-2"><span className="font-medium">{item.label}</span><StatusText tone={item.open ? 'success' : item.waitingPlan && item.until ? 'warning' : 'muted'}>{situation(item)}</StatusText></li>)}
      </ul>
      <form noValidate onSubmit={event => void grant(event)} className="flex flex-col gap-2">
        <AdminFields>
          <Field label="Módulo" htmlFor={`${id}-module`} className="min-w-[160px] flex-[1_1_0]">
            <select id={`${id}-module`} className={adminSelect} value={module} onChange={event => setModule(event.target.value)}>
              {access.map(item => <option key={item.module} value={item.module}>{item.label}</option>)}
            </select>
          </Field>
          <Field label="Até" htmlFor={`${id}-until`} className="min-w-[150px] flex-[1_1_0]">
            <Input id={`${id}-until`} type="date" className={adminInput} value={until} onChange={event => setUntil(event.target.value)} required />
          </Field>
          <Field label="Motivo" htmlFor={`${id}-reason`} className="min-w-[160px] flex-[2_1_0]">
            <Input id={`${id}-reason`} className={adminInput} maxLength={200} placeholder="Teste, negociação, cortesia…" value={reason} onChange={event => setReason(event.target.value)}
              aria-invalid={Boolean(errors.reason)} aria-describedby={errors.reason ? `${id}-reason-error` : undefined} />
          </Field>
          <Button type="submit" disabled={busy !== null || !module} className={adminButton}>{busy === 'grant' ? 'Aguarde…' : 'Liberar módulo'}</Button>
        </AdminFields>
        {errors.reason && <p id={`${id}-reason-error`} className="text-xs text-destructive">{errors.reason}</p>}
        {message && <p role="status" className="text-[12.5px] text-muted-foreground">{message}</p>}
        {errors.form && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{errors.form}</p>}
      </form>
      <DataTable label="Períodos de módulos extras" rows={history} rowKey={row => row.id} empty="Nenhum módulo comprado ou liberado." columns={[
        { header: 'Módulo', width: 'minmax(0, 1fr)', cell: row => labels[row.module] ?? row.module, sub: row => row.source === 'purchase' ? 'Compra' : row.reason },
        { header: 'Período', width: '170px', cell: row => `${day(row.startsAt)} a ${day(row.revokedAt && row.revokedAt < row.endsAt ? row.revokedAt : row.endsAt)}`,
          sub: row => row.revokedAt ? (row.source === 'purchase' ? 'Reembolsado' : 'Encerrada') : null },
        { header: 'Quem', width: '150px', cell: row => row.actorName ?? <span className="text-muted-foreground">{row.source === 'purchase' ? 'Cliente' : 'Automático'}</span> },
        { header: 'Ações', width: '90px', align: 'end', interactive: true, cell: row => row.source === 'grant' && !row.revokedAt && Date.parse(row.endsAt) > Date.now()
          ? <button type="button" className={adminQuietAction} disabled={busy !== null}
              onClick={() => void send({ action: 'revoke', grantId: row.id }, `Cortesia de ${labels[row.module] ?? row.module} encerrada.`, row.id)}>{busy === row.id ? 'Aguarde…' : 'Encerrar'}</button>
          : null },
      ]} />
    </AdminBlock>
  );
}
