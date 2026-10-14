'use client';

import { useEffect, useState } from 'react';
import type { TurnUsage } from '@/lib/chat-status';

/** `used` was charged; `calculated` is what the conversation's model calls cost, charged or not. */
type Credits = { used: number; calculated: number; exempt: boolean; balance: number; trackingStartedAt: string };
/** Dispatched by the chat as `lume:turn-usage` for each usage part a running turn streams. */
export type TurnUsageEvent = { conversationId: string; usage: TurnUsage };
const format = (amount: number) => (amount / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

export function ConversationCredits({ conversationId }: { conversationId: string | null }) {
  const [result, setResult] = useState<{ id: string; credits: Credits } | null>(null);
  const [live, setLive] = useState<TurnUsageEvent | null>(null);
  useEffect(() => {
    if (!conversationId) return;
    let request: AbortController | null = null;
    let generation = 0;
    const refresh = async (settled = false) => {
      if (document.visibilityState !== 'visible') return;
      const current = ++generation;
      request?.abort(); request = new AbortController();
      try {
        const response = await fetch(`/api/conversation-credits?conversationId=${encodeURIComponent(conversationId)}`, { cache: 'no-store', signal: request.signal });
        if (current !== generation) return;
        if (response.status === 401) window.dispatchEvent(new Event('lume:session-ended'));
        if (!response.ok) throw new Error('unavailable');
        const credits = await response.json() as Credits;
        if (current !== generation) return;
        setResult({ id: conversationId, credits });
        // The turn ended and its charge is in the totals now.
        if (settled) setLive(null);
      } catch { if (current === generation) setResult(null); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    const changed = () => void refresh(true);
    const visible = () => void refresh();
    const turn = (event: Event) => {
      const detail = (event as CustomEvent<TurnUsageEvent>).detail;
      if (detail?.conversationId !== conversationId) return;
      // Once recorded, the turn is in the totals; showing it on top would count it twice.
      if (detail.usage.settled) { setLive(null); void refresh(); } else setLive(detail);
    };
    window.addEventListener('lume:credits-changed', changed);
    window.addEventListener('lume:turn-usage', turn);
    document.addEventListener('visibilitychange', visible);
    return () => {
      generation++; request?.abort(); clearInterval(timer);
      window.removeEventListener('lume:credits-changed', changed); window.removeEventListener('lume:turn-usage', turn);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [conversationId]);
  const credits = result?.id === conversationId ? result.credits : null;
  const turn = live?.conversationId === conversationId ? live.usage : null;
  const extra = turn?.calculated ?? 0;
  const exempt = credits?.exempt ?? turn?.exempt ?? false;
  const base = credits ? (exempt ? credits.calculated : credits.used) : null;
  const running = turn ? ` +${format(extra)}${turn.running ? '…' : ''}` : '';
  const title = credits ? [
    `Créditos desta conversa contabilizados desde ${new Date(credits.trackingStartedAt).toLocaleDateString('pt-BR')}. Histórico anterior não incluído.`,
    ...(turn && !exempt ? [`Esta resposta usou ${format(extra)} até agora${turn.running ? ', e a etapa em andamento ainda não foi calculada' : ''}. O desconto acontece quando ela termina.`] : []),
    ...(exempt ? ['Conta isenta: o uso é calculado, sem desconto do saldo.'] : []),
    ...(!exempt && credits.calculated > credits.used ? [`Respostas que não terminaram não são cobradas (uso calculado: ${format(credits.calculated)}).`] : []),
  ].join(' ') : 'Créditos indisponíveis';
  const usedLabel = base === null ? 'indisponíveis' : `${format(base)}${turn ? `, mais ${format(extra)} desta resposta em andamento` : ''}`;
  return <span className="flex min-w-0 flex-wrap justify-end gap-x-3 gap-y-0.5 text-right font-mono text-[11px] leading-4 text-muted-foreground md:block md:text-[10px] md:leading-3" title={title}>
    <span className="block" aria-label={`${exempt ? 'Uso calculado nesta conversa, conta isenta' : 'Créditos usados nesta conversa'}: ${usedLabel}`}>
      {exempt ? 'uso' : 'conversa'} {base === null ? '—' : format(base)}{running}
    </span>
    <span className="block" aria-label={`Saldo de créditos: ${credits ? format(credits.balance) : 'indisponível'}${turn && !exempt && extra ? `, cerca de ${format(credits ? credits.balance - extra : 0)} ao concluir` : ''}`}>
      {exempt ? 'isento · ' : ''}saldo {credits ? `${turn && !exempt && extra ? '≈' : ''}${format(turn && !exempt ? credits.balance - extra : credits.balance)}` : '—'}
    </span>
  </span>;
}
