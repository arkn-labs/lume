import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '@/components/text';
import { dayMonth, isOpenActivity, isUrgent, type AgendaActivity } from '@k5/contracts/agenda';
import { contextOf } from '@/components/agenda/agenda-rows';
import { useAiNoticeGate } from '@/components/chat/ai-notice';
import { MenuSheet } from '@/components/choice-field';
import { ApiRequestError } from '@/lib/api';
import { delegateTask, type AgendaChoices } from '@/lib/agenda';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

export type TaskStatus = AgendaActivity['status'];

/** The web's board columns, in its order. */
export const taskColumns: readonly { status: TaskStatus; title: string }[] = [
  { status: 'pending', title: 'A fazer' },
  { status: 'in_progress', title: 'Em andamento' },
  { status: 'completed', title: 'Concluídas' },
  { status: 'cancelled', title: 'Canceladas' },
];

/** A column takes most of the screen, as the web's 85% on a phone, so the next one peeks at the edge. */
const COLUMN_SHARE = 0.85;
const GAP = 12;
const dueLabel = (activity: AgendaActivity, today: string) => (!activity.dueOn ? 'sem data' : activity.dueOn === today ? 'hoje' : dayMonth(activity.dueOn));
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

type CardProps = {
  activity: AgendaActivity; today: string; names: AgendaChoices; saving: boolean; busy: boolean;
  onMove: (activity: AgendaActivity) => void; onDelegate: (activity: AgendaActivity) => void;
};

/** A task on the board, as the web's card: the title that opens it, its case and client, the due date, the Lume's action and "Mover para…". */
function Card({ activity, today, names, saving, busy, onMove, onDelegate }: CardProps) {
  const colors = useColors();
  const open = isOpenActivity(activity);
  const overdue = open && Boolean(activity.dueOn) && activity.dueOn! < today;
  const about = contextOf(activity, names);
  const lume = activity.agentConversationId ? 'Abrir sessão do Lume' : open ? 'Delegar ao Lume' : '';
  return (
    <View style={{ gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.card, paddingVertical: 10, paddingHorizontal: 12, opacity: saving ? 0.6 : 1 }}>
      <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/tarefa/[id]', params: { id: activity.id } })} hitSlop={{ top: 6, bottom: 6 }}
        style={({ pressed }) => ({ minHeight: 32, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{activity.title}</Text>
      </Pressable>
      {about ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{about}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {isUrgent(activity, today) ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
        <Text style={{ color: colors.foreground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{dueLabel(activity, today)}</Text>
        {overdue ? <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>atrasada</Text> : null}
      </View>
      {saving ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 12 }}>Salvando…</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Mover ${activity.title}`} disabled={saving} onPress={() => onMove(activity)}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: saving ? 0.4 : pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.foreground, fontSize: 14 }}>Mover para…</Text>
        </Pressable>
        {lume ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => onDelegate(activity)}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: busy ? 0.4 : pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.brandInk, fontSize: 14 }}>{lume}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Tarefas as the web's board: A fazer, Em andamento, Concluídas and Canceladas side by side, scrolled sideways.
 * The web drags a card to another column; on a phone each card's "Mover para…" lists the other columns.
 */
export function TaskBoard({ activities, today, names, saving, move }: {
  activities: AgendaActivity[]; today: string; names: AgendaChoices; saving: ReadonlySet<string>; move: (activity: AgendaActivity, status: TaskStatus) => void;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const columnWidth = Math.round((width - 32) * COLUMN_SHARE);
  const [moving, setMoving] = useState<AgendaActivity | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const aiNotice = useAiNoticeGate();

  // The Lume opens the conversation in its own tab, as the task's page does.
  async function delegate(activity: AgendaActivity) {
    if (activity.agentConversationId && !isOpenActivity(activity)) {
      router.dismissTo({ pathname: '/', params: { conversa: activity.agentConversationId, titulo: activity.title } });
      return;
    }
    setBusy(true); setFailure('');
    try {
      if (!await aiNotice.cleared()) return;
      const { conversationId } = await delegateTask(activity.id);
      router.dismissTo({ pathname: '/', params: { conversa: conversationId, titulo: activity.title } });
    } catch (cause) {
      setFailure(failureOf(cause, 'Não foi possível iniciar a sessão.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16 }}>{failure}</AlertText> : null}
      <ScrollView horizontal accessibilityLabel="Quadro de tarefas" showsHorizontalScrollIndicator={false} snapToInterval={columnWidth + GAP} decelerationRate="fast"
        contentContainerStyle={{ gap: GAP, paddingHorizontal: 16, paddingBottom: 24 }}>
        {taskColumns.map(column => {
          const tasks = activities.filter(activity => activity.status === column.status);
          return (
            <View key={column.status} accessibilityLabel={column.title} style={{ width: columnWidth, gap: 8, borderRadius: 12, padding: 6, backgroundColor: colors.muted }}>
              <View style={{ minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 }}>
                <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>{column.title}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{tasks.length}</Text>
              </View>
              {tasks.length ? tasks.map(activity => (
                <Card key={activity.id} activity={activity} today={today} names={names} saving={saving.has(activity.id)} busy={busy}
                  onMove={setMoving} onDelegate={item => void delegate(item)} />
              )) : <Text style={{ color: colors.mutedForeground, fontSize: 13, paddingHorizontal: 6, paddingBottom: 8 }}>Nenhuma tarefa.</Text>}
            </View>
          );
        })}
      </ScrollView>
      <MenuSheet label={moving ? `Mover “${moving.title}” para` : 'Mover para'} open={moving !== null} onClose={() => setMoving(null)}
        items={moving ? taskColumns.filter(column => column.status !== moving.status).map(column => ({ label: column.title, run: () => move(moving, column.status) })) : []} />
      {aiNotice.sheet}
    </View>
  );
}
