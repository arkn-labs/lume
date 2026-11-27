'use client';

import { useState } from 'react';

export type PlanView = { state: 'paid' | 'trial' | 'expired'; paidUntil: string | null; trialEndsAt: string };
export type PlanAction = 'subscribe' | 'month' | 'cancel';

export const planDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });
export const planMoney = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Where the plan stands, in one line for the Plano screen and the gate. */
export function planStatus(plan: PlanView): { text: string; tone: 'success' | 'warning' | 'danger' } {
  if (plan.state === 'paid' && plan.paidUntil) return { text: `Ativo até ${planDay(plan.paidUntil)}`, tone: 'success' };
  if (plan.state === 'trial') return { text: `Teste grátis até ${planDay(plan.trialEndsAt)}`, tone: 'warning' };
  return plan.paidUntil
    ? { text: `Venceu em ${planDay(plan.paidUntil)}`, tone: 'danger' }
    : { text: `Teste grátis terminou em ${planDay(plan.trialEndsAt)}`, tone: 'danger' };
}

const requests: Record<PlanAction, { url: string; method: 'POST' | 'DELETE'; failure: string }> = {
  subscribe: { url: '/api/billing/subscription', method: 'POST', failure: 'Não foi possível abrir a assinatura.' },
  month: { url: '/api/billing/checkout', method: 'POST', failure: 'Não foi possível abrir o pagamento.' },
  cancel: { url: '/api/billing/subscription', method: 'DELETE', failure: 'Não foi possível cancelar a assinatura.' },
};

/** Opens a checkout on the Asaas page, or cancels the subscription and reloads the plan. */
export function usePlanAction(onCancelled: () => void) {
  const [pending, setPending] = useState<PlanAction | null>(null);
  const [error, setError] = useState('');
  async function run(action: PlanAction) {
    const request = requests[action];
    setPending(action);
    setError('');
    try {
      const response = await fetch(request.url, { method: request.method });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : request.failure);
      if (action === 'cancel') { setPending(null); onCancelled(); return; }
      if (typeof body.url !== 'string') throw new Error(request.failure);
      window.location.assign(body.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : request.failure);
      setPending(null);
    }
  }
  return { pending, error, run };
}
