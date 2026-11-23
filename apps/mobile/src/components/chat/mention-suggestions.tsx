import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { CHAT_MENTION_KIND_LABELS, mentionKey, type ChatMention } from '@k5/contracts/chat-mention-contract';
import { useColors } from '@/lib/theme';

type Props = { items: ChatMention[]; loading: boolean; error: string; onChoose: (item: ChatMention) => void };

/** The list that opens above the message field after "@"; a tap puts "@Nome" in the text. */
export function MentionSuggestions({ items, loading, error, onChoose }: Props) {
  const colors = useColors();
  const note = (text: string, color: string) => <Text style={{ color, fontSize: 14, padding: 12 }}>{text}</Text>;
  return (
    <View accessibilityLabel="Sugestões para mencionar" style={{ maxHeight: 240, borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.lg, backgroundColor: colors.card }}>
      {loading && !items.length ? (
        <ActivityIndicator accessibilityLabel="Buscando…" color={colors.brand} style={{ padding: 12 }} />
      ) : error ? (
        note(error, colors.destructive)
      ) : !items.length ? (
        note('Nada encontrado com esse nome.', colors.mutedForeground)
      ) : (
        <ScrollView keyboardShouldPersistTaps="always">
          {items.map(item => (
            <Pressable
              key={mentionKey(item)}
              accessibilityRole="button"
              accessibilityLabel={`Mencionar ${item.label}, ${CHAT_MENTION_KIND_LABELS[item.kind]}`}
              onPress={() => onChoose(item)}
              style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: pressed ? colors.secondary : 'transparent' })}
            >
              <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{item.label}</Text>
              <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>
                {[...new Set([CHAT_MENTION_KIND_LABELS[item.kind], item.detail].filter(Boolean))].join(' · ')}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
