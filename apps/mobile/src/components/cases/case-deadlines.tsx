import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { deadlineTimeline, TIMELINE_SHOWN, type CaseTask, type DeadlineTone } from '@k5/contracts/case-task';
import { TaskRow } from '@/components/cases/case-sections';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

const DOT = 16;
const RING = 4;
const CHECK = 22;
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type Props = { deadlines: CaseTask[]; today: string; saving: string | null; onToggle: (task: CaseTask) => void; onAdd: () => void };

/**
 * The web's Prazos card (case-deadlines.tsx) on a phone: a grey card with the title in Lora and the "+", and the
 * deadlines as a vertical line, late ones first with a red dot, today with a blue one. Past the nearest few, the rest
 * open as a list under the line. Each deadline keeps the app's one-tap check at the end of its line.
 */
export function CaseDeadlines({ deadlines, today, saving, onToggle, onAdd }: Props) {
  const colors = useColors();
  const [showAll, setShowAll] = useState(false);
  const marks = deadlineTimeline(deadlines, today);
  const rest = deadlines.slice(TIMELINE_SHOWN);
  const dotColor: Record<DeadlineTone | 'today', string> = { danger: colors.destructive, warning: colors.warning, muted: colors.borderStrong, today: colors.brand };
  const toneColor: Record<DeadlineTone, string> = { danger: colors.destructive, warning: colors.warningInk, muted: colors.mutedForeground };
  const dot = (color: string) => (
    <View style={{ width: DOT + RING * 2, height: DOT + RING * 2, margin: -RING, borderRadius: DOT, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: color }} />
    </View>
  );

  return (
    <View accessibilityLabel="Prazos" style={{ marginHorizontal: 16, marginTop: 16, borderRadius: 24, backgroundColor: colors.canvas, paddingHorizontal: 20, paddingVertical: 20 }}>
      <View style={{ minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 20, letterSpacing: -0.3 }}>Prazos</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Novo prazo" onPress={onAdd} hitSlop={6}
          style={({ pressed }) => ({ width: 36, height: 36, marginRight: -8, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Icon name={{ ios: 'plus', android: 'add' }} color={colors.foreground} size={16} />
        </Pressable>
      </View>
      {!deadlines.length ? <Text style={{ color: colors.mutedForeground, fontSize: 13.5, marginTop: 12 }}>Nenhum prazo aberto.</Text> : (
        <View style={{ marginTop: 16 }}>
          <View style={{ position: 'absolute', top: 8, bottom: 8, left: DOT / 2 - 1, width: 2, backgroundColor: colors.borderStrong }} />
          {marks.map((mark, index) => {
            const last = index === marks.length - 1;
            if (mark.kind === 'today') {
              return (
                <View key="today" style={{ flexDirection: 'row', gap: 12, paddingBottom: last ? 0 : 16 }}>
                  {dot(dotColor.today)}
                  <Text style={{ color: colors.brandInk, fontSize: 13.5, lineHeight: 18 }}>Hoje</Text>
                </View>
              );
            }
            const { task, phrase, tone } = mark;
            const busy = saving === task.id;
            return (
              <View key={task.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingBottom: last ? 0 : 16, opacity: busy ? 0.5 : 1 }}>
                <View style={{ marginTop: 1 }}>{dot(dotColor[tone])}</View>
                <View accessible accessibilityLabel={`${task.title}, ${phrase}`} style={{ flex: 1, gap: 1 }}>
                  <Text style={{ color: toneColor[tone], fontSize: 13.5, lineHeight: 18 }}>{capitalized(phrase)}</Text>
                  <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 19 }}>{task.title}</Text>
                </View>
                {/* The app's one-tap "done", kept from the old checkbox list; the task then moves to Tarefas, struck through. */}
                <Pressable accessibilityRole="checkbox" accessibilityLabel={`Concluir ${task.title}`} accessibilityState={{ checked: false, disabled: busy }}
                  disabled={busy} onPress={() => onToggle(task)} hitSlop={8}
                  style={({ pressed }) => ({ width: 36, height: 36, marginTop: -4, marginRight: -8, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
                  <View style={{ width: CHECK, height: CHECK, borderRadius: CHECK / 2, borderWidth: 1.5, borderColor: colors.input }} />
                </Pressable>
              </View>
            );
          })}
        </View>
      )}
      {rest.length ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showAll }} onPress={() => setShowAll(value => !value)}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', marginTop: 4, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{showAll ? 'Mostrar menos' : `Ver todos os ${deadlines.length}`}</Text>
        </Pressable>
      ) : null}
      {showAll && rest.length ? (
        <View style={{ marginHorizontal: -16 }}>
          {rest.map(task => <TaskRow key={task.id} task={task} today={today} busy={saving === task.id} onToggle={onToggle} />)}
        </View>
      ) : null}
    </View>
  );
}
