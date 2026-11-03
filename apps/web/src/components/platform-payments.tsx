import Link from 'next/link';
import type { ReactNode } from 'react';
import type { FinancePayment } from '@/lib/billing/platform-billing';
import { formatUsd } from '@/lib/billing/usage-pricing';
import { appNavigation } from '@/lib/navigation';
import { DataTable, StatusText, type DataColumn, type StatusTone } from './canvas/canvas-controls';
import { adminLink, adminQuietAction } from './admin/admin-blocks';

export const formatMoney = (value: number) => (value/100).toLocaleString('pt-BR',{ style: 'currency', currency: 'BRL' });
export const formatDate = (value: string) => new Date(value).toLocaleDateString('pt-BR',{ dateStyle: 'short', timeZone: 'America/Sao_Paulo' });
export const paymentStatuses = { PENDING: 'Aguardando pagamento', PAID: 'Pago', REFUNDED: 'Reembolsado', EXPIRED: 'Expirado', CANCELLED: 'Cancelado' };
const paymentTones: Record<FinancePayment['status'], StatusTone> = { PENDING: 'warning', PAID: 'success', REFUNDED: 'muted', EXPIRED: 'muted', CANCELLED: 'muted' };
export const PAYMENTS_PER_PAGE = 25;

const moduleNames = Object.fromEntries(appNavigation.map(item => [item.slug, item.label])) as Record<string, string>;
const kindLabel = (payment: FinancePayment) =>
  `${payment.kind === 'SUBSCRIPTION' ? 'Assinatura mensal' : payment.kind === 'CREDITS' ? `Uso extra (${formatUsd(payment.extraUsageMicro ?? 0)})`
    : payment.kind === 'MODULE' && payment.module ? `Um mês de ${moduleNames[payment.module] ?? payment.module}` : 'Um mês avulso'}${payment.devMode ? ', teste' : ''}`;
const refundPending = (payment: FinancePayment) => Boolean(payment.actionStatus && payment.actionStatus !== 'SUCCEEDED');

/**
 * Payments as the prototype's table. With `showClient` (Financeiro) the office leads the row;
 * on a client's page the date does, and `actions` adds the row's own buttons beside the receipt.
 */
export function PlatformPayments({ payments, showClient = false, actions }: { payments: FinancePayment[]; showClient?: boolean; actions?: (payment: FinancePayment) => ReactNode }) {
  const kind: DataColumn<FinancePayment> = { header: 'Tipo', width: showClient ? '140px' : 'minmax(0, 1fr)', cell: kindLabel,
    sub: payments.some(refundPending) ? payment => refundPending(payment) ? 'Reembolso em confirmação' : undefined : undefined };
  const date: DataColumn<FinancePayment> = { header: 'Data', width: '96px', cell: payment => formatDate(payment.paidAt ?? payment.createdAt) };
  const columns: DataColumn<FinancePayment>[] = [
    ...(showClient
      ? [{ header: 'Escritório', width: 'minmax(0, 1fr)', cell: (payment: FinancePayment) => <Link className={adminLink} href={`/app/admin/clients/${payment.officeId}`}>{payment.officeName}</Link> }, kind, date]
      : [date, kind]),
    { header: 'Valor', width: showClient ? '96px' : '100px', align: 'end', cell: payment => formatMoney(payment.amount) },
    { header: 'Situação', width: '168px', cell: payment => <StatusText tone={paymentTones[payment.status]}>{paymentStatuses[payment.status]}</StatusText> },
    { header: '', width: actions ? '176px' : '96px', align: 'end', cell: payment => (
      <span className="inline-flex flex-wrap justify-end gap-x-3">
        {payment.receiptUrl && <a className={adminQuietAction} href={payment.receiptUrl} target="_blank" rel="noreferrer">Comprovante</a>}
        {actions?.(payment)}
      </span>
    ) },
  ];
  return <DataTable label="Cobranças" rows={payments} rowKey={payment => payment.id} columns={columns} empty="Nenhuma cobrança encontrada." />;
}
