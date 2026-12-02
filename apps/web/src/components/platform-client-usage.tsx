'use client';

import Link from 'next/link';
import { useRouter } from '@/components/lume/canvas-navigation';
import { useId, useState } from 'react';
import { WarningCircleIcon } from '@/components/ui/icons';
import { formatUsd, MICRO } from '@/lib/billing/usage-pricing';
import type { UsageAdminOverview, UsageEntryRow } from '@/lib/billing/usage';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { DataTable, Field, StatusText } from './canvas/canvas-controls';
import { AdminBlock, AdminBlockHead, AdminFact, AdminFacts, AdminFields, adminButton, adminFooterLink, adminInput } from './admin/admin-blocks';
import { LimitMeter } from './admin/usage-charts';

const day = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
const signed = (micro: number) => `${micro > 0 ? '+' : '−'}${formatUsd(Math.abs(micro))}`;
const percentFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

/** What each kind of entry reads as when it carries no description of its own. */
const entryKinds: Record<UsageEntryRow['kind'], string> = {
  initial: 'Créditos iniciais (antigo)', plan: 'Créditos do mês do plano (antigo)', purchase: 'Uso extra', admin_grant: 'Uso extra concedido',
  usage: 'Uso de IA', ocr: 'Leitura de páginas digitalizadas', refund: 'Estorno',
};
const reason = (entry: UsageEntryRow) => entry.description || entryKinds[entry.kind];

/**
 * A client's usage window for the platform administrator, using the unified limit vocabulary:
 * Janela, Limite usado, Custo na janela and Uso extra.
 */
export function PlatformClientUsage({ officeId, usage }: { officeId: string; usage: UsageAdminOverview }) {
  const router = useRouter();
  const id = useId();
  const [amount, setAmount] = useState('');
  const [motive, setMotive] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ amount?: string; motive?: string; form?: string }>({});
  const [message, setMessage] = useState('');

  async function grant(event: React.FormEvent) {
    event.preventDefault();
    const value = Number(amount.replace(',', '.'));
    const next = {
      amount: Number.isFinite(value) && value >= 0.01 && value <= 1_000 ? undefined : 'Informe de US$ 0,01 a US$ 1.000.',
      motive: motive.trim() ? undefined : 'Informe o motivo.',
    };
    setErrors(next);
    setMessage('');
    if (next.amount || next.motive) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/platform/offices/${officeId}/usage`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ usd: value, reason: motive.trim(), requestId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível adicionar o uso extra.');
      setMessage(`${formatUsd(Math.round(value * MICRO))} de uso extra adicionados à janela atual.`);
      setAmount(''); setMotive(''); setRequestId(crypto.randomUUID());
      router.refresh();
    } catch (failure) {
      setErrors({ form: failure instanceof Error ? failure.message : 'Não foi possível adicionar o uso extra.' });
    } finally { setBusy(false); }
  }

  const share = usage.limitMicro > 0 ? usage.usedMicro / usage.limitMicro : usage.usedMicro > 0 ? 1 : 0;
  const windowLabel = usage.window.kind === 'plan' ? `Mês do plano, renova em ${day(usage.window.end)}` : 'Uso inicial (antes do plano)';

  return (
    <AdminBlock labelledBy={`${id}-title`}>
      <AdminBlockHead id={`${id}-title`} level={3} title="Limite e movimentações"
        actions={<Link href={`/app/admin/usage?office=${officeId}`} className={adminFooterLink}>Abrir gráficos em Uso e Justisia</Link>} />
      <LimitMeter used={share} label="Limite usado na janela atual" />
      <AdminFacts>
        <AdminFact label="Janela">{windowLabel}</AdminFact>
        <AdminFact label="Limite usado">
          <StatusText tone={share >= 1 ? 'danger' : share >= 0.8 ? 'warning' : 'muted'}>{percentFormat.format(share)}</StatusText>
        </AdminFact>
        <AdminFact label="Custo na janela">{formatUsd(usage.usedMicro)} de {formatUsd(usage.limitMicro)}</AdminFact>
        <AdminFact label="Uso extra">{formatUsd(usage.extraMicro)}</AdminFact>
      </AdminFacts>
      <form noValidate onSubmit={event => void grant(event)} className="flex flex-col gap-2">
        <AdminFields>
          <Field label="Uso extra (US$)" htmlFor={`${id}-amount`} className="min-w-[140px] flex-[1_1_0]">
            <Input id={`${id}-amount`} className={adminInput} inputMode="decimal" placeholder="0,01 a 1.000" value={amount} onChange={event => setAmount(event.target.value.replace(/[^\d.,]/g, ''))}
              aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${id}-amount-error` : undefined} />
          </Field>
          <Field label="Motivo" htmlFor={`${id}-reason`} className="min-w-[140px] flex-[3_1_0]">
            <Input id={`${id}-reason`} className={adminInput} maxLength={200} placeholder="Por que este uso extra" value={motive} onChange={event => setMotive(event.target.value)}
              aria-invalid={Boolean(errors.motive)} aria-describedby={errors.motive ? `${id}-reason-error` : undefined} />
          </Field>
          <Button type="submit" disabled={busy} className={adminButton}>{busy ? 'Aguarde…' : 'Adicionar uso extra'}</Button>
        </AdminFields>
        {errors.amount && <p id={`${id}-amount-error`} className="text-xs text-destructive">{errors.amount}</p>}
        {errors.motive && <p id={`${id}-reason-error`} className="text-xs text-destructive">{errors.motive}</p>}
        {message && <p role="status" className="text-[12.5px] text-muted-foreground">{message}</p>}
        {errors.form && <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{errors.form}</p>}
      </form>
      <DataTable label="Últimas movimentações de uso" rows={usage.entries} rowKey={entry => entry.id} empty="Nenhuma movimentação ainda." columns={[
        { header: 'Quando', width: '64px', cell: entry => day(entry.createdAt) },
        { header: 'Valor', width: '96px', align: 'end', cell: entry => signed(entry.amount) },
        { header: 'Motivo', width: 'minmax(0, 1fr)', cell: reason },
        { header: 'Quem', width: '190px', cell: entry => entry.actorName ?? <span className="text-muted-foreground">Automático</span> },
      ]} />
    </AdminBlock>
  );
}
