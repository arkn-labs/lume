import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { AlertText } from '@/components/alert-text';
import { usePushDevice } from '@/components/notifications/use-push-device';
import { useColors } from '@/lib/theme';

/** Perfil's switch for push on this phone. Categories and quiet hours stay on the site, shared with the browser. */
export function PushDeviceSection() {
  const colors = useColors();
  const { device, busy, error, retry, activate, deactivate, openSettings } = usePushDevice();

  if (!device && !error) return null;
  if (device?.status === 'unavailable') return null;

  const on = device?.status === 'on';
  const blocked = device?.status === 'off' && !device.canAsk;
  const action = !device
    ? { label: 'Tentar novamente', onPress: () => void retry() }
    : device.status === 'on'
      ? { label: 'Desativar', onPress: () => void deactivate(device.subscriptionId) }
      : blocked
        ? { label: 'Abrir os ajustes', onPress: openSettings }
        : { label: 'Ativar', onPress: () => void activate() };
  const description = on
    ? 'Ativadas. A tela bloqueada mostra só o tipo do aviso.'
    : blocked
      ? 'Desligadas nos ajustes do aparelho. Permita as notificações do Lume e volte aqui.'
      : 'Receba os avisos do Lume neste aparelho, mesmo com o app fechado.';

  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>Notificações neste aparelho</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{description}</Text>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={action.onPress}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', opacity: busy ? 0.5 : 1 }}
      >
        <Text style={{ color: colors.brandInk, fontSize: 16, fontWeight: '500' }}>{busy ? 'Aguarde…' : action.label}</Text>
      </Pressable>
    </View>
  );
}
