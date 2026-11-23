import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';
import type { WeekDay, WeekMark } from '@/lib/week';
import { Quiet, Section } from './section';

const LONG_WEEKDAY: Record<string, string> = { Seg: 'Segunda', Ter: 'Terça', Qua: 'Quarta', Qui: 'Quinta', Sex: 'Sexta', Sáb: 'Sábado', Dom: 'Domingo' };
const DOT = 8;

const openAgenda = () => router.navigate('/agenda');

function Day({ item }: { item: WeekDay }) {
  const colors = useColors();
  const markColor: Record<WeekMark, string> = { late: colors.destructive, soon: colors.warning, later: colors.borderStrong };
  const count = item.marks.length === 1 ? '1 prazo' : `${item.marks.length} prazos`;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${LONG_WEEKDAY[item.weekday]}, dia ${item.day}: ${count}`} accessibilityState={{ selected: item.today }} onPress={openAgenda}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 72, alignItems: 'center', gap: 2, paddingVertical: 8, paddingHorizontal: 2, borderRadius: tokens.radii.md,
        backgroundColor: item.today ? colors.selected : pressed ? colors.accent : 'transparent' })}>
      <Text style={{ color: item.today ? colors.brandInk : colors.mutedForeground, fontSize: 12.5, fontWeight: item.today ? '500' : '400' }}>{item.today ? 'Hoje' : item.weekday}</Text>
      <Text style={{ color: colors.foreground, fontSize: 20, lineHeight: 25, fontVariant: ['tabular-nums'] }}>{item.day}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, paddingTop: 4 }}>
        {item.marks.map((mark, index) => <View key={index} style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: markColor[mark] }} />)}
      </View>
    </Pressable>
  );
}

/** "Esta semana", as the web's: Monday to Sunday, one dot per open deadline in the color of its urgency; each day opens the Agenda. */
export function WeekSummary({ days, failed }: { days: WeekDay[] | null; failed: boolean }) {
  const colors = useColors();
  return (
    <Section title="Esta semana" action={{ label: 'Abrir a Agenda', onPress: openAgenda }}>
      {failed ? <Quiet alert>Não foi possível carregar os prazos da semana.</Quiet>
        : days ? <View style={{ flexDirection: 'row', gap: 4 }}>{days.map(item => <Day key={item.date} item={item} />)}</View>
        : <View accessibilityLabel="Carregando a semana…" style={{ height: 72, borderRadius: tokens.radii.lg, backgroundColor: colors.muted }} />}
    </Section>
  );
}
