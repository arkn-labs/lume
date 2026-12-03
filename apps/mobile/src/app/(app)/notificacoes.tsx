import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Text } from '@/components/text';
import type { NotificationView } from '@k5/contracts/notifications/contracts';
import { NotificationRow } from '@/components/notifications/notification-row';
import { PushInvite } from '@/components/notifications/push-invite';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import {
  archiveAllNotifications, archiveNotification, deleteAllNotifications, listNotifications, openNotification, type NotificationTab,
} from '@/lib/notifications';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

const TABS: { tab: NotificationTab; label: string; empty: string }[] = [
  { tab: 'new', label: 'Novas', empty: 'Nada novo por aqui.' },
  { tab: 'archived', label: 'Arquivadas', empty: 'Nenhuma notificação arquivada.' },
];

const failure = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

/** The person's notifications, as the web's panel: what is new, and what was already read or archived. */
export default function NotificacoesTab() {
  const colors = useColors();
  const [tab, setTab] = useState<NotificationTab>('new');
  const [items, setItems] = useState<NotificationView[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // A reload started later wins: switching tabs fast never shows the other tab's list.
  const generation = useRef(0);

  const load = useCallback(async (view: NotificationTab) => {
    const current = ++generation.current;
    setError('');
    try {
      const page = await listNotifications(view);
      if (current !== generation.current) return;
      setItems(page.notifications);
      setNextCursor(page.nextCursor);
    } catch (cause) {
      if (current === generation.current) setError(failure(cause, 'Não foi possível carregar as notificações.'));
    }
  }, []);
  // Coming back to the tab brings what arrived meanwhile.
  useFocusEffect(useCallback(() => { void load(tab); }, [load, tab]));

  function changeTab(next: NotificationTab) {
    if (next === tab) return;
    setTab(next);
    setItems(null);
    setNextCursor(null);
  }

  async function refresh() {
    setRefreshing(true);
    await load(tab);
    setRefreshing(false);
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true);
    try {
      const page = await listNotifications(tab, nextCursor);
      if (current !== generation.current) return;
      setItems(shown => [...(shown ?? []), ...page.notifications]);
      setNextCursor(page.nextCursor);
    } catch (cause) {
      setError(failure(cause, 'Não foi possível carregar mais notificações.'));
    } finally {
      setLoadingMore(false);
    }
  }

  // Each change runs alone, then the list reloads from the server.
  async function change(key: string, action: () => Promise<void>, fallback: string) {
    setBusy(key);
    setError('');
    try {
      await action();
      await load(tab);
    } catch (cause) {
      setError(failure(cause, fallback));
    } finally {
      setBusy(null);
    }
  }

  async function open(item: NotificationView) {
    setBusy(item.id);
    setError('');
    try {
      const destination = await openNotification(item.id);
      if (destination) router.push(destination);
      await load(tab);
    } catch (cause) {
      setError(failure(cause, 'Não foi possível abrir a notificação.'));
    } finally {
      setBusy(null);
    }
  }

  function confirmDeleteAll() {
    Alert.alert('Excluir todas as notificações?', 'As notificações novas e arquivadas serão excluídas da sua conta. Esta ação não pode ser desfeita.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir todas', style: 'destructive', onPress: () => void change('delete', deleteAllNotifications, 'Não foi possível excluir as notificações.') },
    ]);
  }

  const working = busy !== null;
  const newest = items?.[0];
  const action = (label: string, onPress: () => void, destructive = false) => (
    <Pressable accessibilityRole="button" disabled={working} onPress={onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: working ? 0.5 : 1 }}>
      <Text style={{ color: destructive ? colors.destructive : colors.brandInk, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
  const empty = TABS.find(item => item.tab === tab)!.empty;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 12 }}>
      <View style={{ paddingHorizontal: 16, gap: 12 }}>
        <PushInvite />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {TABS.map(item => {
            const active = item.tab === tab;
            return (
              <Pressable
                key={item.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: active, disabled: working }}
                disabled={working}
                onPress={() => changeTab(item.tab)}
                hitSlop={{ top: 2, bottom: 2 }}
                style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: active ? colors.accent : 'transparent' }}
              >
                <Text style={{ color: active ? colors.foreground : colors.mutedForeground, fontSize: 15, fontWeight: active ? '600' : '400' }}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {/* The actions get their own line: beside the tabs they do not fit a phone's width. */}
        {items?.length ? (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
            {tab === 'new' && newest && items.length > 1
              ? action(busy === 'all' ? 'Arquivando…' : 'Arquivar todas', () => void change('all', () => archiveAllNotifications(newest), 'Não foi possível arquivar as notificações.'))
              : null}
            {action(busy === 'delete' ? 'Excluindo…' : 'Excluir todas', confirmDeleteAll, true)}
          </View>
        ) : null}
      </View>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingTop: 8 }}>{error}</AlertText> : null}
      {!items && !error ? <ActivityIndicator accessibilityLabel="Carregando notificações…" color={colors.brand} style={{ flex: 1 }} /> : null}
      {!items && error ? <View style={{ padding: 16 }}><PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load(tab)} /></View> : null}
      {items ? (
        <FlatList {...TAB_BAR_SCROLL}
          data={items}
          keyExtractor={item => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
          ListEmptyComponent={<Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{empty}</Text>}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 16 }} />}
          renderItem={({ item }) => (
            <NotificationRow
              item={item}
              unread={tab === 'new'}
              busy={busy === item.id}
              onOpen={next => void open(next)}
              onArchive={tab === 'new' ? next => void change(next.id, () => archiveNotification(next.id), 'Não foi possível arquivar.') : undefined}
            />
          )}
          ListFooterComponent={nextCursor ? (
            <View style={{ padding: 16 }}>
              <PrimaryButton label="Carregar mais" busyLabel="Carregando…" busy={loadingMore} onPress={() => void loadMore()} />
            </View>
          ) : undefined}
        />
      ) : null}
    </View>
  );
}
