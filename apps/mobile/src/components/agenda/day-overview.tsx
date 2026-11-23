import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import type { AgendaActivity } from '@k5/contracts/agenda';
import { Icon } from '@/components/icon';
import { newIdempotencyKey, updateActivity } from '@/lib/agenda';
import { ApiRequestError } from '@/lib/api';
import { dayOf, loadDay, publicationRows, todayItems, todayMeetings, type DaySources, type TodayItem, type TodayTarget } from '@/lib/day-overview';
import { useColors } from '@/lib/theme';
import { useUnreadNotifications } from '@/lib/unread';
import { Row } from './agenda-rows';
import { AlertText } from '@/components/alert-text';

const VISIBLE_ROWS = 8;
const VISIBLE_PUBLICATIONS = 6;
const wholeMoney = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const glyphs = {
  meeting: { ios: 'calendar', android: 'calendar_today' },
  fee: { ios: 'wallet.pass', android: 'account_balance_wallet' },
  'case-task': { ios: 'folder', android: 'folder' },
  publication: { ios: 'envelope.open', android: 'drafts' },
} as const;

function Lead({ name }: { name: keyof typeof glyphs }) {
  const colors = useColors();
  return <View style={{ width: 52, alignItems: 'center' }}><Icon name={glyphs[name]} color={colors.mutedForeground} /></View>;
}

function open(target: TodayTarget) {
  if (target.kind === 'task') router.push({ pathname: '/tarefa/[id]', params: { id: target.activity.id } });
  else if (target.kind === 'meeting') router.push({ pathname: '/agenda-form', params: { id: target.activity.id } });
  else if (target.kind === 'case-task') router.push({ pathname: '/casos/[id]', params: { id: target.caseId } });
  else router.push({ pathname: '/honorario/[id]', params: { id: target.agreementId } });
}

/** A figure that opens where it comes from, as the web's KPI tile. */
function Stat({ label, value, urgent, onPress }: { label: string; value: string; urgent?: boolean; onPress?: () => void }) {
  const colors = useColors();
  const tile = (pressed: boolean) => ({ flexBasis: '47%' as const, flexGrow: 1, gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.lg,
    backgroundColor: pressed ? colors.accent : colors.card, paddingHorizontal: 16, paddingVertical: 14 });
  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {urgent ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
      </View>
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 21, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </>
  );
  // A figure with nowhere to open is read as text, not as a button that is switched off.
  if (!onPress) return <View accessible accessibilityLabel={`${label}: ${value}`} style={tile(false)}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={({ pressed }) => tile(pressed)}>
      {body}
    </Pressable>
  );
}

/** A section with its title and the link on the right, as the web's CanvasSection. */
function Section({ title, link, onLink, children }: { title: string; link: string; onLink: () => void; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 19 }}>{title}</Text>
        <Pressable accessibilityRole="link" onPress={onLink} hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.foreground, fontSize: 14 }}>{link}</Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

function Quiet({ children, alert, onRetry }: { children: string; alert?: boolean; onRetry?: () => void }) {
  const colors = useColors();
  return (
    <Text accessibilityRole={alert ? 'alert' : undefined} style={{ color: colors.mutedForeground, fontSize: 14, paddingVertical: 12 }}>
      {children}
      {onRetry ? <Text accessibilityRole="button" onPress={onRetry} style={{ color: colors.foreground, textDecorationLine: 'underline' }}> Tentar novamente</Text> : null}
    </Text>
  );
}

function TodayRow({ item, busy, onComplete }: { item: TodayItem; busy: boolean; onComplete: (task: AgendaActivity) => void }) {
  const colors = useColors();
  const { target } = item;
  const lead = target.kind === 'task' ? (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={`Concluir ${item.title}`} accessibilityState={{ checked: false, disabled: busy }}
      disabled={busy} onPress={() => onComplete(target.activity)} hitSlop={4}
      style={({ pressed }) => ({ width: 52, minHeight: 56, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Text style={{ color: colors.mutedForeground, fontSize: 20 }}>☐</Text>
    </Pressable>
  ) : <Lead name={target.kind} />;
  return (
    <Row lead={lead} title={item.title} detail={item.detail ?? undefined} meta={item.urgent ? `Venceu em ${item.when}` : item.when} late={Boolean(item.urgent)}
      label={[item.title, item.detail, item.urgent, item.when].filter(Boolean).join(', ')} onPress={() => open(target)} />
  );
}

/** "Para hoje": what is late under its own label, then the rest of the day, as the web's TodayList. */
function TodayList({ items, failed, partial, busy, onComplete, onRetry }: {
  items: TodayItem[]; failed: boolean; partial: boolean; busy: ReadonlySet<string>; onComplete: (task: AgendaActivity) => void; onRetry: () => void;
}) {
  const colors = useColors();
  const late = items.filter(item => item.urgent);
  const rest = items.filter(item => !item.urgent);
  const visibleLate = late.slice(0, VISIBLE_ROWS);
  const visibleRest = rest.slice(0, Math.max(0, VISIBLE_ROWS - visibleLate.length));
  const hidden = items.length - visibleLate.length - visibleRest.length;
  const label = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '500', paddingHorizontal: 8, paddingTop: 4 }}>{text}</Text>;
  const rows = (list: TodayItem[]) => list.map(item => <TodayRow key={item.key} item={item} busy={busy.has(item.key)} onComplete={onComplete} />);
  if (failed) return <Quiet alert onRetry={onRetry}>Não foi possível carregar o dia.</Quiet>;
  return (
    <View>
      {visibleLate.length ? <>{label('Atrasados')}{rows(visibleLate)}{visibleRest.length ? label('Hoje') : null}</> : null}
      {rows(visibleRest)}
      {hidden > 0 ? <Row lead={<View style={{ width: 52 }} />} title={`Mais ${hidden} no Calendário`} meta="" label={`Mais ${hidden} no Calendário`} onPress={() => router.navigate('/agenda')} /> : null}
      {!items.length ? <Quiet>Nada para hoje. Nenhuma tarefa, reunião ou parcela pendente.</Quiet> : null}
      {partial ? <Quiet alert onRetry={onRetry}>Parte do dia não carregou.</Quiet> : null}
    </View>
  );
}

/**
 * The web's Agenda "Hoje" on a phone: the day's figures as tiles, "Para hoje" (tasks, shared-case tasks,
 * today's meetings and fees due by tomorrow) and the courts' publications of the day when Processos is open.
 * It reads the day each time the screen comes back; a new `revision` (a pull) reads it again; `onTasks` opens the Tarefas view;
 * `caseNames` names a task's case, as the web's rows.
 */
export function DayOverview({ revision, caseNames, onTasks }: { revision: number; caseNames: Record<string, string>; onTasks: () => void }) {
  const colors = useColors();
  const unread = useUnreadNotifications();
  const [sources, setSources] = useState<DaySources | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState('');
  const now = new Date();
  const dayKey = dayOf(now).today;
  const day = useMemo(() => dayOf(new Date(`${dayKey}T12:00:00`)), [dayKey]);
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const found = await loadDay(day);
      if (mine === request.current) { setSources(found); setFailed(false); }
    } catch {
      if (mine === request.current) setFailed(true);
    }
  }, [day]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  // The first revision is the screen's own; only a pull, which changes it, reads again.
  const pulled = useRef(revision);
  useEffect(() => {
    if (revision === pulled.current) return;
    pulled.current = revision;
    void load();
  }, [revision, load]);

  const items = useMemo(() => (sources ? todayItems(sources, day, new Date(), caseNames) : []), [sources, day, caseNames]);
  const loading = !sources && !failed;
  const late = items.filter(item => item.urgent).length;
  const due = items.filter(item => (item.target.kind === 'task' || item.target.kind === 'case-task') && !item.urgent).length;
  const meetings = sources ? todayMeetings(sources.meetings, day).length : null;
  const publications = sources?.publications ? publicationRows(sources.publications) : null;
  const retry = () => void load();

  async function complete(task: AgendaActivity) {
    const key = `task:${task.id}`;
    setFailure('');
    setBusy(current => new Set(current).add(key));
    try {
      await updateActivity(task, { status: 'completed' }, newIdempotencyKey());
      setSources(current => current && { ...current, tasks: current.tasks.filter(item => item.id !== task.id) });
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível concluir a tarefa.');
    } finally {
      setBusy(current => { const next = new Set(current); next.delete(key); return next; });
    }
  }

  return (
    <View accessibilityLabel="Hoje" style={{ gap: 20 }}>
      <View accessibilityLabel="Resumo do dia" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Stat label="Vencem hoje" value={loading || failed ? '–' : String(due)} onPress={onTasks} />
        <Stat label="Atrasados" value={loading || failed ? '–' : String(late)} urgent={late > 0} onPress={onTasks} />
        <Stat label="Reuniões hoje" value={meetings === null ? '–' : String(meetings)} />
        {sources?.fees
          ? <Stat label="A receber no mês" value={wholeMoney(sources.fees.summary.pendingCents)} onPress={() => router.navigate('/honorarios')} />
          : <Stat label="Notificações novas" value={String(unread)} onPress={() => router.navigate('/notificacoes')} />}
      </View>
      {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
      <Section title="Para hoje" link="Ver tarefas" onLink={onTasks}>
        {loading ? <Quiet>Carregando o que é para hoje…</Quiet>
          : <TodayList items={items} failed={failed} partial={Boolean(sources?.partialCaseTasks)} busy={busy} onComplete={task => void complete(task)} onRetry={retry} />}
      </Section>
      {loading || publications ? (
        <Section title="Publicações de hoje" link="Abrir Processos" onLink={() => router.navigate('/processos')}>
          {loading ? <Quiet>Carregando as publicações de hoje…</Quiet> : sources?.publicationsFailed
            ? <Quiet alert onRetry={retry}>Não foi possível carregar as publicações.</Quiet>
            : publications!.length ? <View>
              {publications!.slice(0, VISIBLE_PUBLICATIONS).map(row => (
                <Row key={row.key} lead={<Lead name="publication" />} title={row.title} detail={row.detail ?? undefined} meta={row.count > 1 ? String(row.count) : ''}
                  label={[row.title, row.detail, row.count > 1 ? `${row.count} publicações` : ''].filter(Boolean).join(', ')}
                  onPress={() => (row.caseId ? router.push({ pathname: '/casos/[id]', params: { id: row.caseId } }) : router.navigate('/processos'))} />
              ))}
              {publications!.length > VISIBLE_PUBLICATIONS ? <Row lead={<View style={{ width: 52 }} />} title={`Mais ${publications!.length - VISIBLE_PUBLICATIONS} em Processos`} meta=""
                label={`Mais ${publications!.length - VISIBLE_PUBLICATIONS} em Processos`} onPress={() => router.navigate('/processos')} /> : null}
            </View> : <Quiet>Nenhuma publicação disponibilizada hoje.</Quiet>}
        </Section>
      ) : null}
    </View>
  );
}
