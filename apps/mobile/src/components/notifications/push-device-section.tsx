import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { AlertText } from '@/components/alert-text';
import { activatePushDevice, deactivatePushDevice, readPushDevice, type PushDevice } from '@/lib/push-device';
import { useColors } from '@/lib/theme';

const failure = (cause: unknown) => (cause instanceof Error && cause.message ? cause.message : 'Não foi possível concluir. Tente novamente.');

/** Perfil's switch for push on this phone. Categories and quiet hours stay on the site, shared with the browser. */
export function PushDeviceSection() {
  const colors = useColors();
  const [device, setDevice] = useState<PushDevice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A tap wins: a read that started before it is dropped, and none starts while it runs.
  const generation = useRef(0);
  const acting = useRef(false);

  const run = useCallback(async (action: () => Promise<PushDevice>, tapped: boolean) => {
    if (acting.current) return;
    const current = ++generation.current;
    acting.current = tapped;
    if (tapped) setBusy(true);
    setError('');
    try {
      const next = await action();
      if (current === generation.current) setDevice(next);
    } catch (cause) {
      if (current === generation.current) setError(failure(cause));
    } finally {
      if (tapped) {
        acting.current = false;
        setBusy(false);
      }
    }
  }, []);
  // Coming back from the system's settings, or from another screen, shows the state as it is now.
  useFocusEffect(useCallback(() => { void run(readPushDevice, false); }, [run]));

  if (!device && !error) return null;
  if (device?.status === 'unavailable') return null;

  const on = device?.status === 'on';
  const blocked = device?.status === 'off' && !device.canAsk;
  const action = !device
    ? { label: 'Tentar novamente', onPress: () => void run(readPushDevice, true) }
    : device.status === 'on'
      ? { label: 'Desativar', onPress: () => void run(() => deactivatePushDevice(device.subscriptionId), true) }
      : blocked
        ? { label: 'Abrir os ajustes', onPress: () => void Linking.openSettings().catch(() => setError('Não foi possível abrir os ajustes do aparelho.')) }
        : { label: 'Ativar', onPress: () => void run(activatePushDevice, true) };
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
