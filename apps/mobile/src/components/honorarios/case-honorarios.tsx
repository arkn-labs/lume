import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/text';
import { dateLabel, money, type CaseHonorarios, type HonorariosView } from '@k5/contracts/honorarios';
import { Row } from '@/components/agenda/agenda-rows';
import { Choices } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { listCaseHonorarios } from '@/lib/honorarios';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** The case route answers fifty at a time. */
const PAGE = 50;
const views: { value: HonorariosView; label: string }[] = [{ value: 'pending', label: 'Pendentes' }, { value: 'received', label: 'Recebidos' }, { value: 'cancelled', label: 'Cancelados' }];
const states: Record<CaseHonorarios['installments'][number]['status'], string> = { pending: 'Pendente', partial: 'Recebido em parte', received: 'Recebido', cancelled: 'Cancelado' };
/** An office without the Honorários module gets 403: the web shows no panel then, and neither does the app. */
const LOCKED = 403;

type Load = { kind: 'loading' } | { kind: 'locked' } | { kind: 'error'; message: string } | { kind: 'ready'; data: CaseHonorarios };

/**
 * The web's "Honorários" panel of a case: the case's installments by situation, the sums, and "Abrir Honorários",
 * which opens the list filtered by the case. A row opens its agreement, to manage it or only to read it.
 */
export function CaseHonorariosSection({ caseId, revision }: { caseId: string; revision: number }) {
  const colors = useColors();
  const [view, setView] = useState<HonorariosView>('pending');
  const [offset, setOffset] = useState(0);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const request = useRef(0);

  const read = useCallback(async () => {
    const mine = ++request.current;
    try {
      const data = await listCaseHonorarios(caseId, view, offset);
      if (mine !== request.current) return;
      // A later page that came back empty (fewer installments now) goes back to the first.
      if (offset > 0 && data.installments.length === 0) return setOffset(0);
      setLoad({ kind: 'ready', data });
    } catch (cause) {
      if (mine !== request.current) return;
      if (cause instanceof ApiRequestError && cause.status === LOCKED) return setLoad({ kind: 'locked' });
      setLoad({ kind: 'error', message: cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar os honorários.' });
    }
  }, [caseId, view, offset]);
  useEffect(() => { void read(); }, [read, revision]);

  if (load.kind === 'locked') return null;
  const quiet = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 6 }}>{text}</Text>;
  return (
    <View style={{ gap: 8, paddingTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }}>
        <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600' }}>Honorários</Text>
        <QuietButton bare label="Abrir Honorários" onPress={() => router.navigate({ pathname: '/honorarios', params: { caseId } })} />
      </View>
      {quiet('Os participantes consultam os valores. Só quem criou gerencia os honorários.')}
      <View style={{ paddingHorizontal: 16 }}>
        <Choices label="Estado dos honorários" value={view} options={views} onChange={next => { setView(next); setOffset(0); setLoad({ kind: 'loading' }); }} />
      </View>
      {load.kind === 'loading' ? <ActivityIndicator accessibilityLabel="Carregando honorários…" color={colors.brand} style={{ paddingVertical: 12 }} />
        : load.kind === 'error' ? (
          <View style={{ paddingHorizontal: 16, gap: 8 }}>
            <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{load.message}</AlertText>
            <QuietButton label="Tentar novamente" onPress={() => void read()} />
          </View>
        ) : <>
          <Text style={{ color: colors.foreground, fontSize: 14, paddingHorizontal: 16, fontVariant: ['tabular-nums'] }}>
            Total {money(load.data.summary.totalCents)} · Recebido {money(load.data.summary.receivedCents)} · Pendente {money(load.data.summary.pendingCents)}
          </Text>
          {load.data.installments.length ? load.data.installments.map((row, index) => {
            const detail = `Parcela ${row.number} de ${row.installmentCount} · ${dateLabel(row.dueOn)} · ${states[row.status]}`;
            const amount = `${money(row.amountCents)} · Saldo ${money(row.pendingCents)}`;
            return (
              <View key={row.id}>
                {index ? <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} /> : null}
                <Row lead={<View style={{ width: 16 }} />} title={row.title} detail={detail} meta={amount} status={row.canManage ? 'Gerenciar' : 'Consultar'} urgent={row.overdue}
                  label={`${row.title}, ${detail}, ${amount}, ${row.canManage ? 'Gerenciar honorário' : 'Consultar honorário'}`}
                  onPress={() => router.push({ pathname: '/honorario/[id]', params: { id: row.agreementId } })} />
              </View>
            );
          }) : quiet('Nenhum honorário neste estado para o caso.')}
          {load.data.total > PAGE ? (
            <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
              <View style={{ flex: 1 }}><QuietButton label="Anteriores" disabled={offset === 0} onPress={() => setOffset(Math.max(0, offset - PAGE))} /></View>
              <View style={{ flex: 1 }}><QuietButton label="Próximos" disabled={offset + PAGE >= load.data.total} onPress={() => setOffset(offset + PAGE)} /></View>
            </View>
          ) : null}
        </>}
    </View>
  );
}
