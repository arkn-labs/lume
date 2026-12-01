'use client';

import { useRouter } from '@/components/lume/canvas-navigation';
import { useState } from 'react';
import { WarningCircleIcon } from '@/components/ui/icons';
import type { FinancePayment } from '@/lib/billing/platform-billing';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from './ui/alert-dialog';
import { adminButton, adminInput, adminQuietAction } from './admin/admin-blocks';
import { PlatformPayments, formatMoney } from './platform-payments';

type RefundTarget = {
  officeId: string;
  officeName: string;
  targetId: string;
  amount: number;
  sandbox: boolean;
  extraUsage: boolean;
  module: boolean;
  subscription: boolean;
};

type Notice = { place: 'table' | 'dialog'; tone: 'status' | 'alert'; text: string };

/** Payments table for Receita with the same Copiar link and Reembolsar actions available on the client page. */
export function PlatformFinancePayments({ payments }: { payments: FinancePayment[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [fallbackLink, setFallbackLink] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<RefundTarget | null>(null);

  async function copy(url: string) {
    setFallbackLink(null);
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ place: 'table', tone: 'status', text: 'Link copiado.' });
    } catch {
      setFallbackLink(url);
      setNotice({ place: 'table', tone: 'alert', text: 'Não foi possível copiar automaticamente. Selecione o link abaixo e copie.' });
    }
  }

  async function confirmRefund() {
    if (!refunding) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`/api/platform/offices/${encodeURIComponent(refunding.officeId)}/billing`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'refund', targetId: refunding.targetId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível concluir o reembolso.');
      setRefunding(null);
      setNotice({ place: 'table', tone: 'status', text: `Reembolso solicitado para ${refunding.officeName}. A confirmação pode levar alguns instantes.` });
      router.refresh();
    } catch (failure) {
      setNotice({ place: 'dialog', tone: 'alert', text: failure instanceof Error ? failure.message : 'Não foi possível concluir o reembolso.' });
    } finally {
      setBusy(false);
    }
  }

  function actions(payment: FinancePayment) {
    return <>
      {payment.status === 'PENDING' && (
        <button type="button" className={adminQuietAction} onClick={() => void copy(payment.url)}>Copiar link</button>
      )}
      {payment.status === 'PAID' && payment.refundable && !payment.actionStatus && (
        <button type="button" disabled={busy} className={adminQuietAction}
          onClick={() => setRefunding({
            officeId: payment.officeId, officeName: payment.officeName, targetId: payment.id, amount: payment.amount,
            sandbox: payment.devMode, extraUsage: payment.kind === 'CREDITS', module: payment.kind === 'MODULE', subscription: payment.kind === 'SUBSCRIPTION',
          })}>Reembolsar</button>
      )}
    </>;
  }

  return <>
    <PlatformPayments payments={payments} showClient actions={actions} />
    {fallbackLink && (
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="min-w-0 flex-1"><span className="sr-only">Link de pagamento</span><Input className={adminInput} value={fallbackLink} readOnly onFocus={event => event.target.select()} /></label>
        <Button variant="outline" className={adminButton} onClick={() => void copy(fallbackLink)}>Copiar link</Button>
      </div>
    )}
    {notice?.place === 'table' && (notice.tone === 'status'
      ? <p role="status" className="text-[12.5px] text-muted-foreground">{notice.text}</p>
      : <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{notice.text}</p>)}

    <AlertDialog open={Boolean(refunding)} onOpenChange={open => { if (!open && !busy) { setRefunding(null); setNotice(null); } }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirmar reembolso integral</AlertDialogTitle>
          <AlertDialogDescription>
            {refunding?.officeName}, {formatMoney(refunding?.amount ?? 0)}{refunding?.sandbox ? ', pagamento de teste' : ''}.{' '}
            {refunding?.extraUsage
              ? 'O valor integral será devolvido e o uso extra será retirado do limite, mesmo que já tenha sido usado. Esta ação não pode ser desfeita.'
              : refunding?.module
                ? 'O valor integral será devolvido e o mês do módulo será encerrado na hora; meses comprados depois dele são antecipados. Esta ação não pode ser desfeita.'
                : refunding?.subscription
                  ? 'O valor integral deste mês será devolvido, e o mês correspondente deixa de contar como mês do plano, com seu limite de uso. A assinatura não será cancelada e as próximas cobranças continuam. Esta ação não pode ser desfeita.'
                  : 'O valor integral será devolvido, e o mês correspondente deixa de contar como mês do plano, com seu limite de uso. Esta ação não pode ser desfeita.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {notice?.place === 'dialog' && (
          <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />{notice.text}</p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Voltar</AlertDialogCancel>
          <Button disabled={busy} onClick={() => void confirmRefund()}>{busy ? 'Aguarde…' : 'Confirmar reembolso'}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
