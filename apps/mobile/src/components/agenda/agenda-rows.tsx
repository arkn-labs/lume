import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { activityDate, clockTime, dayMonth, dayWord, isOpenActivity, isUrgent, statusWords, type AgendaActivity } from '@k5/contracts/agenda';
import { Icon } from '@/components/icon';
import type { AgendaChoices, Choice } from '@/lib/agenda';
import { useColors } from '@/lib/theme';

const nameIn = (choices: Choice[], id: string | null) => (id ? choices.find(choice => choice.id === id)?.name : undefined);

/** What the activity is about: its case, its client and who is responsible, in that order, as the web's rows. */
export function contextOf(activity: AgendaActivity, names: AgendaChoices) {
  return [nameIn(names.cases, activity.caseId), nameIn(names.clients, activity.clientId), nameIn(names.members, activity.assigneeId)].filter(Boolean).join(' · ') || undefined;
}

const openTask = (activity: AgendaActivity) => router.push({ pathname: '/tarefa/[id]', params: { id: activity.id } });
const openMeeting = (activity: AgendaActivity) => router.push({ pathname: '/agenda-form', params: { id: activity.id } });

/**
 * A row of the office's lists, as the web's CanvasRow: title over its detail, the meta and the situation on the right, the urgent dot
 * before the meta. A `late` meta is a deadline gone by, in red as the web's, without the dot.
 */
export function Row({ lead, title, detail, meta, status, urgent, late, struck, label, onPress }: {
  lead: ReactNode; title: string; detail?: string; meta: string; status?: string; urgent?: boolean; late?: boolean; struck?: boolean; label: string; onPress: () => void;
}) {
  const colors = useColors();
  return (
    <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center' }}>
      {lead}
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
        style={({ pressed }) => ({ flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingRight: 16, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} style={{ color: struck ? colors.mutedForeground : colors.foreground, fontSize: 16, textDecorationLine: struck ? 'line-through' : 'none' }}>{title}</Text>
          {detail ? <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text> : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {urgent && !late ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
            <Text style={{ color: late ? colors.destructive : colors.foreground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{meta}</Text>
          </View>
          {status ? <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{status}</Text> : null}
        </View>
      </Pressable>
    </View>
  );
}

const glyphs = {
  cancelled: { ios: 'xmark', android: 'close' },
  meeting: { ios: 'calendar', android: 'calendar_today' },
  deadline: { ios: 'clock', android: 'schedule' },
} as const;

function Glyph({ name }: { name: keyof typeof glyphs }) {
  const colors = useColors();
  return <View style={{ width: 52, alignItems: 'center' }}><Icon name={glyphs[name]} color={colors.mutedForeground} /></View>;
}

type TaskProps = { activity: AgendaActivity; today: string; names: AgendaChoices; busy: boolean; onToggle: (activity: AgendaActivity) => void };

/** A row of Tarefas: the checkbox, the title over its case and client, the due date and the situation. */
export function TaskRow({ activity, today, names, busy, onToggle }: TaskProps) {
  const colors = useColors();
  const done = activity.status === 'completed';
  const overdue = isOpenActivity(activity) && Boolean(activity.dueOn) && activity.dueOn! < today;
  const status = overdue && activity.status === 'pending' ? 'Atrasada' : statusWords[activity.status];
  const meta = activity.dueOn ? (activity.dueOn === today ? 'hoje' : dayMonth(activity.dueOn)) : 'sem data';
  const lead = activity.status === 'cancelled' ? <Glyph name="cancelled" /> : (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={`${done ? 'Reabrir' : 'Concluir'} ${activity.title}`} accessibilityState={{ checked: done, disabled: busy }}
      disabled={busy} onPress={() => onToggle(activity)} hitSlop={4}
      style={({ pressed }) => ({ width: 52, minHeight: 56, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Text style={{ color: done ? colors.brandInk : colors.mutedForeground, fontSize: 20 }}>{done ? '☑' : '☐'}</Text>
    </Pressable>
  );
  return (
    <Row lead={lead} title={activity.title} detail={contextOf(activity, names)} meta={meta} status={status} urgent={isUrgent(activity, today)} late={overdue} struck={done}
      label={`${activity.title}, ${status}, ${meta}`} onPress={() => openTask(activity)} />
  );
}

/** A row of Agenda: a meeting at its time, a deadline on its date, and the day in words. A meeting opens to edit, a task its page. */
export function AgendaRow({ activity, today, names }: { activity: AgendaActivity; today: string; names: AgendaChoices }) {
  const meeting = activity.kind === 'meeting';
  const date = activityDate(activity);
  const about = contextOf(activity, names);
  const detail = meeting
    ? [`${clockTime(activity.startsAt!)} às ${clockTime(activity.endsAt!)}`, about].filter(Boolean).join(' · ')
    : [isOpenActivity(activity) ? 'Prazo' : statusWords[activity.status], about].filter(Boolean).join(' · ');
  const meta = meeting ? clockTime(activity.startsAt!) : date ? dayMonth(date) : '';
  const status = date ? dayWord(date, today, { withDate: meeting }) : undefined;
  const late = !meeting && isOpenActivity(activity) && Boolean(date) && date! < today;
  return (
    <Row lead={<Glyph name={meeting ? 'meeting' : 'deadline'} />} title={activity.title} detail={detail} meta={meta} status={status} urgent={!meeting && isUrgent(activity, today)} late={late}
      label={[activity.title, detail, status].filter(Boolean).join(', ')} onPress={() => (meeting ? openMeeting(activity) : openTask(activity))} />
  );
}
