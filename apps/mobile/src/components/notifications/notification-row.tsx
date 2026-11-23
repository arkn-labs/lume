import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import type { NotificationView } from '@k5/contracts/notifications/contracts';
import { useColors } from '@/lib/theme';

const timeLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

type Props = { item: NotificationView; unread: boolean; busy: boolean; onOpen: (item: NotificationView) => void; onArchive?: (item: NotificationView) => void };

/** A notification as the web's panel shows it: title, summary and time, with Arquivar beside the new ones. */
export function NotificationRow({ item, unread, busy, onOpen, onArchive }: Props) {
  const colors = useColors();
  const when = timeLabel.format(new Date(item.createdAt));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', opacity: busy ? 0.5 : 1 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[item.title, item.summary, when].filter(Boolean).join(', ')}
        disabled={busy}
        onPress={() => onOpen(item)}
        style={({ pressed }) => ({ flex: 1, minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}
      >
        <Text style={{ color: unread ? colors.foreground : colors.mutedForeground, fontSize: 16, fontWeight: unread ? '500' : '400' }}>{item.title}</Text>
        {item.summary ? <Text numberOfLines={2} style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{item.summary}</Text> : null}
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{when}</Text>
      </Pressable>
      {onArchive ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Arquivar ${item.title}`}
          disabled={busy}
          onPress={() => onArchive(item)}
          hitSlop={8}
          style={({ pressed }) => ({ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: pressed ? colors.accent : 'transparent' })}
        >
          <Text style={{ color: colors.brandInk, fontSize: 14, fontWeight: '500' }}>Arquivar</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
