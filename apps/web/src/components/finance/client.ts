'use client';

import { useRef, useState } from 'react';
import { z } from 'zod';
import { READ_REQUEST_HEADER } from '@/lib/query/write-requests';
import { money } from '@/components/honorarios/editor';
import type {
  FinanceAccount,
  FinanceCategory,
  FinanceEntry,
  FinanceRecurrence,
  FinanceSettlement,
} from '@/lib/finance/contracts';

export type FinanceOperation =
  | 'overview' | 'cashflow' | 'dre'
  | 'list-accounts' | 'create-account' | 'update-account' | 'archive-account'
  | 'list-transfers' | 'create-transfer' | 'cancel-transfer'
  | 'list-categories' | 'create-category' | 'update-category' | 'archive-category'
  | 'list-entries' | 'get-entry' | 'options'
  | 'create-entry' | 'update-entry' | 'settle-entry' | 'reverse-settlement' | 'cancel-entry'
  | 'list-recurrences' | 'update-recurrence' | 'extend-recurrence' | 'cancel-recurrence'
  | 'bill-reimbursement' | 'write-off-reimbursement';

const readOperations: ReadonlySet<FinanceOperation> = new Set([
  'overview', 'cashflow', 'dre',
  'list-accounts', 'list-transfers', 'list-categories',
  'list-entries', 'get-entry', 'options', 'list-recurrences',
]);

export async function financeCall<T>(
  operation: FinanceOperation,
  input: Record<string, unknown>,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`/api/finance/${operation}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(readOperations.has(operation) ? { [READ_REQUEST_HEADER]: '1' } : {}),
    },
    body: JSON.stringify(input),
    signal,
    cache: 'no-store',
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = z.object({ error: z.string() }).safeParse(body);
    throw new Error(
      response.status === 401
        ? 'Sua sessão expirou. Entre novamente para continuar.'
        : failure.success
          ? failure.data.error
          : 'Não foi possível concluir. Tente novamente.',
    );
  }
  const result = schema.safeParse(body);
  if (!result.success) throw new Error('Não foi possível conferir a resposta. Tente novamente.');
  return result.data;
}

export function useFinanceMutation<T>(schema: z.ZodType<T>, onSaved: (data: T) => void) {
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(operation: FinanceOperation, input: Record<string, unknown>) {
    if (running.current) return;
    const fingerprint = JSON.stringify([operation, input]);
    if (attempt.current?.fingerprint !== fingerprint) {
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    }
    running.current = true;
    setPending(true);
    setError('');
    try {
      const data = await financeCall(operation, { ...input, idempotencyKey: attempt.current.key }, schema);
      onSaved(data);
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Não foi possível falar com a Justisia. Tente novamente.');
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { submit, pending, error, setError };
}

export function signedMoney(cents: number): string {
  if (cents < 0) return `−${money(Math.abs(cents))}`;
  return money(cents);
}

export function saoPauloToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function monthBounds(today = saoPauloToday()): { from: string; to: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ym = today.slice(0, 7);
  return { from: `${ym}-01`, to: `${ym}-${String(lastDay).padStart(2, '0')}` };
}

export function yearBounds(today = saoPauloToday()): { from: string; to: string } {
  const year = today.slice(0, 4);
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

export function quarterBounds(today = saoPauloToday()): { from: string; to: string } {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const startMonth = Math.floor((month - 1) / 3) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  return {
    from: `${year}-${String(startMonth).padStart(2, '0')}-01`,
    to: `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

export const accountKindLabels: Record<FinanceAccount['kind'], string> = {
  checking: 'Conta corrente',
  cash: 'Caixa físico',
  asaas: 'Conta Asaas',
  investment: 'Investimento',
  other: 'Outra conta',
};

export const dreGroupLabels: Record<FinanceCategory['dreGroup'], string> = {
  fee_income: 'Receita de honorários',
  other_income: 'Outras receitas',
  tax_and_fees: 'Impostos e taxas',
  case_cost: 'Custas e despesas de casos',
  partner_payout: 'Repasses a parceiros',
  operating_expense: 'Despesas operacionais',
  owner_draw: 'Distribuição de lucros',
};

export const settlementMethodLabels: Record<FinanceSettlement['method'], string> = {
  pix: 'Pix',
  transfer: 'Transferência',
  boleto: 'Boleto',
  card: 'Cartão',
  cash: 'Dinheiro',
  debit: 'Débito',
  other: 'Outro',
};

export const frequencyLabels: Record<FinanceRecurrence['frequency'], string> = {
  weekly: 'Semanal',
  biweekly: 'Quinzenal',
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  yearly: 'Anual',
};

export const reimbursementStatusLabels: Record<FinanceEntry['reimbursementStatus'], string> = {
  none: '',
  pending: 'A cobrar do cliente',
  billed: 'Cobrada do cliente',
  reimbursed: 'Reembolsada',
  written_off: 'Absorvida pelo escritório',
};

export function entryStatusInfo(entry: FinanceEntry): { text: string; tone: 'success' | 'warning' | 'danger' | 'muted' } {
  if (entry.status === 'cancelled') return { text: 'Cancelado', tone: 'muted' };
  if (entry.status === 'settled') return { text: entry.kind === 'income' ? 'Recebido' : 'Pago', tone: 'success' };
  if (entry.overdue) return { text: 'Vencido', tone: 'danger' };
  if (entry.status === 'partial') return { text: entry.kind === 'income' ? 'Recebido em parte' : 'Pago em parte', tone: 'warning' };
  return { text: entry.kind === 'income' ? 'A receber' : 'A pagar', tone: 'muted' };
}
