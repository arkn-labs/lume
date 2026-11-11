import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { openNotification } from '@/lib/notifications';
import { useColors } from '@/lib/theme';

/**
 * Where a push tap or a lume://notificacao/<id> link lands: the server marks the notification read and says
 * where it leads, and this screen gives way to that screen, or to the notifications tab when the app has none.
 */
export default function NotificationScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [error, setError] = useState('');

  const open = useCallback(async () => {
    setError('');
    try {
      const destination = await openNotification(id);
      router.replace(destination ?? '/notificacoes');
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir a notificação.');
    }
  }, [id]);
  useEffect(() => { void open(); }, [open]);

  if (!error) return <ActivityIndicator accessibilityLabel="Abrindo a notificação…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
      <PrimaryButton label="Tentar novamente" busyLabel="Abrindo…" onPress={() => void open()} />
      <PrimaryButton label="Ver notificações" busyLabel="Abrindo…" onPress={() => router.replace('/notificacoes')} />
    </View>
  );
}
