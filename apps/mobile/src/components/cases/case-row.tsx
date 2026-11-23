import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { Text } from '@/components/text';
import { ago, fileCount } from '@k5/contracts/case-labels';
import type { VaultCase } from '@k5/contracts/vault-case';
import { useColors } from '@/lib/theme';

/** A case in the list, as on the web's card: the name, the client, the description, then its files and last change. A tap opens it. */
export function CaseRow({ item }: { item: VaultCase }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.name, item.client.name, item.description].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/casos/[id]', params: { id: item.id } })}
      style={({ pressed }) => ({ minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}
    >
      <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{item.name}</Text>
      {item.client.name ? <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 14 }}>{item.client.name}</Text> : null}
      {item.description ? <Text numberOfLines={2} style={{ color: colors.mutedForeground, fontSize: 14 }}>{item.description}</Text> : null}
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{fileCount(item.documentCount)} · atualizado {ago(item.updatedAt)}</Text>
    </Pressable>
  );
}
