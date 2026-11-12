import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayWord, isOpenActivity, localDate, statusWords, type AgendaActivity } from '@k5/contracts/agenda';
import { useAiNoticeGate } from '@/components/chat/ai-notice';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { delegateTask, getActivity, loadChoices, type AgendaChoices } from '@/lib/agenda';
import { useColors } from '@/lib/theme';

const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');
const instantLabel = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

/** The line over the title, as the web's: the situation and when the task is due. */
function when(activity: AgendaActivity, today: string) {
  if (!activity.dueOn) return statusWords[activity.status];
  if (!isOpenActivity(activity)) return `${statusWords[activity.status]} · ${dateLabel(activity.dueOn)}`;
  return `${statusWords[activity.status]} · ${activity.dueOn < today ? 'venceu' : 'vence'} ${dayWord(activity.dueOn, today, { withDate: true })}`;
}

function Fact({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const colors = useColors();
  const text = <Text style={{ color: onPress ? colors.brandInk : colors.foreground, fontSize: 16, textDecorationLine: onPress ? 'underline' : 'none' }}>{value}</Text>;
  return (
    <View style={{ gap: 2, paddingVertical: 6 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
      {onPress ? <Pressable accessibilityRole="link" accessibilityLabel={`${label}: ${value}`} onPress={onPress} hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>{text}</Pressable> : text}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4, paddingHorizontal: 16, paddingTop: 20 }}>
      <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600' }}>{title}</Text>
      {children}
    </View>
  );
}

/** A task as its own screen, as the web's page: its details, its notes, Editar, and the Lume to carry it out. */
export default function TaskScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [activity, setActivity] = useState<AgendaActivity | null>(null);
  const [names, setNames] = useState<AgendaChoices | null>(null);
  const [error, setError] = useState('');
  const [failure, setFailure] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [delegating, setDelegating] = useState(false);
  const aiNotice = useAiNoticeGate();

  const load = useCallback(async () => {
    setError('');
    setFailure('');
    try {
      const found = await getActivity(id);
      if (found.kind !== 'task') return setError('Registro não encontrado neste escritório.');
      setActivity(found);
    } catch (cause) {
      setError(failureOf(cause, 'Não foi possível carregar a tarefa.'));
    }
    loadChoices().then(setNames).catch(() => setNames(current => current ?? { members: [], clients: [], cases: [] }));
  }, [id]);
  // Read again when the screen comes back from Editar, so the saved fields show.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // The Lume opens the new conversation in its own tab, as the web goes to the session.
  async function delegate(task: AgendaActivity) {
    setDelegating(true);
    setFailure('');
    try {
      if (!await aiNotice.cleared()) return;
      const { conversationId } = await delegateTask(task.id);
      router.dismissTo({ pathname: '/', params: { conversa: conversationId, titulo: task.title } });
    } catch (cause) {
      setFailure(failureOf(cause, 'Não foi possível iniciar a sessão.'));
    } finally {
      setDelegating(false);
    }
  }

  const edit = (
    <Pressable accessibilityRole="button" accessibilityLabel="Editar tarefa" onPress={() => router.push({ pathname: '/agenda-form', params: { id } })} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.brandInk, fontSize: 16 }}>Editar</Text>
    </Pressable>
  );
  const title = <Stack.Screen options={{ title: 'Tarefa', headerRight: activity ? () => edit : undefined }} />;
  if (!activity && !error) return <>{title}<ActivityIndicator accessibilityLabel="Carregando tarefa…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (!activity) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const today = localDate(new Date());
  const nameIn = (list: keyof AgendaChoices, key: string | null) => (key ? names?.[list].find(item => item.id === key)?.name : undefined);
  const caseName = nameIn('cases', activity.caseId);
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 24 + bottom }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {title}
      <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 6 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{when(activity, today)}</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{activity.title}</Text>
      </View>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingTop: 12 }}>{error}</Text> : null}
      <Section title="Detalhes">
        <Fact label="Situação" value={statusWords[activity.status]} />
        <Fact label="Data" value={activity.dueOn ? dateLabel(activity.dueOn) : 'Sem data'} />
        <Fact label="Responsável" value={activity.assigneeId ? nameIn('members', activity.assigneeId) ?? 'Responsável anterior' : 'Sem responsável'} />
        <Fact label="Cliente" value={activity.clientId ? nameIn('clients', activity.clientId) ?? 'Cliente vinculado' : 'Sem cliente'} />
        <Fact label="Caso do Cofre" value={activity.caseId ? caseName ?? 'Abrir caso' : 'Sem caso'}
          onPress={activity.caseId ? () => router.push({ pathname: '/casos/[id]', params: { id: activity.caseId! } }) : undefined} />
        <Fact label="Criada em" value={instantLabel(activity.createdAt)} />
        <Fact label="Atualizada em" value={instantLabel(activity.updatedAt)} />
      </Section>
      <Section title="Observações">
        <Text selectable style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 22 }}>{activity.notes || 'Sem observações.'}</Text>
      </Section>
      <View style={{ paddingHorizontal: 16, paddingTop: 24, gap: 12 }}>
        {failure ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{failure}</Text> : null}
        {activity.agentConversationId
          ? <PrimaryButton label="Abrir sessão do Lume" busyLabel="Abrindo…" onPress={() => router.dismissTo({ pathname: '/', params: { conversa: activity.agentConversationId!, titulo: activity.title } })} />
          : isOpenActivity(activity) ? <PrimaryButton label="Delegar ao Lume" busyLabel="Iniciando…" busy={delegating} onPress={() => void delegate(activity)} /> : null}
      </View>
      {aiNotice.sheet}
    </ScrollView>
  );
}
