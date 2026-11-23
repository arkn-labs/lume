import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { FilterChip } from '@/components/choice-field';
import type { ThreadSummary } from '@/lib/google';
import { triageCategoryLabels, triageNotice, triagePage, triagePriorityLabels, triagePriorityOrder, type EmailTriageItem } from '@/lib/mail-smart';
import { useColors } from '@/lib/theme';

type Category = EmailTriageItem['category'] | 'all';
type Priority = EmailTriageItem['priority'] | 'all';
type Order = 'recent' | 'priority';

const categoryOptions = [{ value: 'all', label: 'Todas' }, ...Object.entries(triageCategoryLabels).map(([value, label]) => ({ value, label }))];
const priorityOptions = [{ value: 'all', label: 'Todas' }, ...Object.entries(triagePriorityLabels).map(([value, label]) => ({ value, label }))];
const orderOptions = [{ value: 'recent', label: 'Mais recentes' }, { value: 'priority', label: 'Prioridade' }];

/** The web's line under a classified conversation: "Clientes · Prioridade Alta · A conferir · Resposta sugerida". */
export const triageLine = (item: EmailTriageItem) =>
  `${triageCategoryLabels[item.category]} · Prioridade ${triagePriorityLabels[item.priority]}${item.uncertain ? ' · A conferir' : ''}${item.needsReply ? ' · Resposta sugerida' : ''}`;

/**
 * The web's "Classificar" for the page on screen: the page goes to mail-triage, each conversation gets its subject and
 * priority, and the list can be filtered and sorted by them. A classification belongs to one page (`pageKey`): another
 * folder, search or page drops it, and an answer for a page left behind is ignored.
 */
export function useMailTriage(pageKey: string, threads: ThreadSummary[]) {
  const [triage, setTriage] = useState<{ pageKey: string; items: EmailTriageItem[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [priority, setPriority] = useState<Priority>('all');
  const [order, setOrder] = useState<Order>('recent');
  const request = useRef(0);

  const visible = useMemo(() => (triage?.pageKey === pageKey ? triage.items : []), [triage, pageKey]);
  const byId = useMemo(() => new Map(visible.map(item => [item.threadId, item])), [visible]);
  const shown = useMemo(() => {
    const filtered = threads.filter(thread => (category === 'all' || byId.get(thread.id)?.category === category) && (priority === 'all' || byId.get(thread.id)?.priority === priority));
    return order === 'priority'
      ? filtered.sort((a, b) => triagePriorityOrder[byId.get(a.id)?.priority ?? 'normal'] - triagePriorityOrder[byId.get(b.id)?.priority ?? 'normal'])
      : filtered;
  }, [threads, byId, category, priority, order]);

  const invalidate = useCallback(() => {
    request.current += 1;
    setBusy(false); setMessage(''); setCategory('all'); setPriority('all'); setOrder('recent');
  }, []);

  async function classify() {
    if (!threads.length) return;
    const mine = ++request.current;
    const ids = threads.map(thread => thread.id);
    setBusy(true); setMessage(''); setTriage(null); setCategory('all'); setPriority('all');
    try {
      const result = await triagePage(ids);
      if (mine !== request.current) return;
      setMessage(triageNotice[result.status]);
      if (result.status === 'evaluated' || result.status === 'partial') setTriage({ pageKey, items: result.items.filter(item => ids.includes(item.threadId)) });
    } catch (cause) {
      if (mine === request.current) setMessage(cause instanceof Error ? cause.message : 'Não foi possível classificar esta página.');
    } finally {
      if (mine === request.current) setBusy(false);
    }
  }

  const filters = { category, priority, order, setCategory, setPriority, setOrder };
  return { busy, message, classified: visible.length > 0, byId, shown, classify, invalidate, filters };
}

/** What the classification says above the list, and its filters while the page is classified. */
export function TriageBar({ triage }: { triage: ReturnType<typeof useMailTriage> }) {
  const colors = useColors();
  const { busy, message, classified, filters } = triage;
  if (!busy && !message && !classified) return null;
  return (
    <View style={{ gap: 10 }}>
      {busy ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 13 }}>Classificando esta página…</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 13 }}>{message}</Text> : null}
      {classified ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <FilterChip label="Categoria" value={filters.category} unfiltered="all" options={categoryOptions} onChange={value => filters.setCategory(value as Category)} />
            <FilterChip label="Prioridade" value={filters.priority} unfiltered="all" options={priorityOptions} onChange={value => filters.setPriority(value as Priority)} />
            <FilterChip label="Ordenar" value={filters.order} unfiltered="recent" options={orderOptions} onChange={value => filters.setOrder(value as Order)} />
          </View>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Filtros e ordem valem apenas para esta página.</Text>
        </>
      ) : null}
    </View>
  );
}
