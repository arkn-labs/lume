import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { localDate } from '@k5/contracts/agenda';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const weekLetters = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR');

// "Novembro de 2026": only the first letter goes up.
function monthLabel(date: Date) {
  const label = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function Arrow({ label, glyph, onPress }: { label: string; glyph: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radii.md, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Text style={{ color: colors.foreground, fontSize: 20 }}>{glyph}</Text>
    </Pressable>
  );
}

/**
 * The web's MonthCard: the month on a card, the chosen day filled in ink, today in the selected tint and a dot
 * under days with activities. A tap chooses the day, and the list above follows it; "Hoje" goes back to today.
 * `status` is the markers' loading or failure line, under the grid.
 */
export function MonthCard({ day, markers, onChange, status }: { day: string; markers: Record<string, number>; onChange: (value: string) => void; status?: string }) {
  const colors = useColors();
  const date = new Date(`${day}T12:00:00`);
  const year = date.getFullYear();
  const month = date.getMonth();
  const start = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const today = localDate(new Date());
  const cells: (string | null)[] = [...Array.from({ length: start }, () => null), ...Array.from({ length: count }, (_, i) => localDate(new Date(year, month, i + 1)))];
  // One row per week with flex cells: percentage widths round per cell and seven of them overflow a wrapping row.
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => cells[w * 7 + d] ?? null));
  const cell = { flex: 1, alignItems: 'center' as const };
  return (
    <View accessibilityLabel="Calendário mensal" style={{ borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.lg, backgroundColor: colors.card, padding: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <Arrow label="Mês anterior" glyph="‹" onPress={() => onChange(localDate(new Date(year, month - 1, 1)))} />
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{monthLabel(date)}</Text>
        <Arrow label="Próximo mês" glyph="›" onPress={() => onChange(localDate(new Date(year, month + 1, 1)))} />
      </View>
      <View importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row' }}>
        {weekLetters.map((letter, i) => <View key={i} style={cell}><Text style={{ color: colors.subtleForeground, fontSize: 12, paddingVertical: 6 }}>{letter}</Text></View>)}
      </View>
      <View style={{ gap: 2 }}>
        {weeks.map((week, w) => <View key={w} style={{ flexDirection: 'row' }}>{week.map((value, i) => {
          if (!value) return <View key={`empty-${i}`} style={cell} />;
          const marked = Boolean(markers[value]);
          const chosen = value === day;
          const label = `${dateLabel(value)}${marked ? `, ${markers[value]} atividade${markers[value] === 1 ? '' : 's'}` : ''}`;
          return (
            <View key={value} style={cell}>
              <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: chosen }} onPress={() => onChange(value)} hitSlop={2}
                style={({ pressed }) => ({ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radii.md,
                  backgroundColor: chosen ? colors.primary : value === today ? colors.selected : pressed ? colors.accent : 'transparent' })}>
                <Text style={{ color: chosen ? colors.primaryForeground : colors.foreground, fontSize: 14, fontWeight: value === today && !chosen ? '600' : '400', fontVariant: ['tabular-nums'] }}>
                  {Number(value.slice(8))}
                </Text>
                {marked ? <View style={{ position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: chosen ? colors.primaryForeground : colors.mutedForeground }} /> : null}
              </Pressable>
            </View>
          );
        })}</View>)}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: colors.mutedForeground }} />
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Dias com atividades</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => onChange(today)} hitSlop={6}
          style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: tokens.radii.md, backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Text style={{ color: colors.foreground, fontSize: 14 }}>Hoje</Text>
        </Pressable>
      </View>
      {status ? <AlertText style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 8 }}>{status}</AlertText> : null}
    </View>
  );
}
