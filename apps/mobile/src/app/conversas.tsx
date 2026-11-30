import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Text } from '@/components/text';
import { ConversationRowActions, useConversationActions } from '@/components/chat/conversation-actions';
import { PrimaryButton } from '@/components/primary-button';
import { applyConversationChange, useConversationChanges } from '@/lib/conversation-changes';
import { ApiRequestError } from '@/lib/api';
import { listConversations, type Conversation } from '@/lib/conversations';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const updatedFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The person's conversations, newest first. Choosing one opens it in the Lume tab. */
export default function ConversationsScreen() {
  const colors = useColors();
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setConversations(await listConversations());
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar as conversas.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const actions = useConversationActions();
  useConversationChanges(change => setConversations(current => current && applyConversationChange(current, change)));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  if (!conversations && !error) return <ActivityIndicator accessibilityLabel="Carregando conversas…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!conversations) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }
  return (
    <>
    <FlatList contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.background }}
      data={conversations}
      keyExtractor={conversation => conversation.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
      ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>Nenhuma conversa ainda.</Text>}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.dismissTo({ pathname: '/', params: { conversa: item.id, titulo: item.title || 'Nova conversa' } })}
            style={({ pressed }) => ({ flex: 1, minHeight: 56, paddingLeft: 16, paddingRight: 8, paddingVertical: 12, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}
          >
            <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{item.title || 'Nova conversa'}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{updatedFormat.format(new Date(item.updatedAt))}</Text>
          </Pressable>
          <ConversationRowActions conversation={item} onRename={actions.rename} onRemove={actions.remove} />
        </View>
      )}
    />
    {actions.dialog}
    </>
  );
}
