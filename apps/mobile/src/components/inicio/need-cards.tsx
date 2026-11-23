import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import type { NeedCard, NeedKind, NeedTarget } from '@/lib/inicio';
import { useColors } from '@/lib/theme';

type Colors = ReturnType<typeof useColors>;
type Glyph = ComponentProps<typeof Icon>['name'];

/** The web's `needLook`: each kind's glyph and the ink of its label (red late, amber due, blue the Lume, muted news). */
const LOOK: Record<NeedKind, { glyph: Glyph; ink: (colors: Colors) => string }> = {
  late: { glyph: { ios: 'hourglass', android: 'hourglass_empty' }, ink: colors => colors.destructive },
  deadline: { glyph: { ios: 'hourglass', android: 'hourglass_empty' }, ink: colors => colors.warningInk },
  send: { glyph: { ios: 'paperplane', android: 'send' }, ink: colors => colors.brandInk },
  action: { glyph: { ios: 'bolt', android: 'bolt' }, ink: colors => colors.brandInk },
  publications: { glyph: { ios: 'newspaper', android: 'newspaper' }, ink: colors => colors.mutedForeground },
};

function open(target: NeedTarget) {
  if (target.kind === 'task') router.push({ pathname: '/tarefa/[id]', params: { id: target.id } });
  else if (target.kind === 'case') router.push({ pathname: '/casos/[id]', params: { id: target.caseId } });
  else if (target.kind === 'publications') router.navigate('/processos');
  // A confirmation opens its conversation here, where the card waits; one without a conversation is in the history.
  else if (target.conversationId) router.setParams({ conversa: target.conversationId, titulo: undefined });
  else router.push('/conversas');
}

/** A flat tile on the canvas tone, as the web's: the label with its glyph, the title, one muted line. */
function Card({ card }: { card: NeedCard }) {
  const colors = useColors();
  const look = LOOK[card.kind];
  const ink = look.ink(colors);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[card.label, card.title, card.detail].filter(Boolean).join(', ')} onPress={() => open(card.target)}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 96, borderRadius: tokens.radii.lg, padding: 16, backgroundColor: pressed ? colors.panel : colors.canvas })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name={look.glyph} color={ink} size={16} />
        <Text numberOfLines={1} style={{ flexShrink: 1, color: ink, fontSize: 13, fontWeight: card.kind === 'publications' ? '400' : '500' }}>{card.label}</Text>
      </View>
      <Text numberOfLines={2} style={{ marginTop: 12, color: colors.foreground, fontSize: 15, lineHeight: 20, fontWeight: '500' }}>{card.title}</Text>
      {card.detail ? <Text numberOfLines={1} style={{ marginTop: 4, color: colors.mutedForeground, fontSize: 13 }}>{card.detail}</Text> : null}
    </Pressable>
  );
}

const GAP = 10;

/** Two columns, as the web's phone grid; an odd last card takes the whole row. */
export function NeedCards({ cards }: { cards: NeedCard[] }) {
  const rows = cards.reduce<NeedCard[][]>((all, card, index) => (index % 2 ? [...all.slice(0, -1), [...all[all.length - 1], card]] : [...all, [card]]), []);
  return (
    <View style={{ gap: GAP }}>
      {rows.map(row => (
        <View key={row[0].key} style={{ flexDirection: 'row', gap: GAP }}>
          {row.map(card => <Card key={card.key} card={card} />)}
        </View>
      ))}
    </View>
  );
}
