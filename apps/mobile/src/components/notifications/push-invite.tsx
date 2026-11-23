import { tokens } from '@k5/design-tokens';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { AlertText } from '@/components/alert-text';
import { usePushDevice } from '@/components/notifications/use-push-device';
import { useColors } from '@/lib/theme';

/** Once the person says no, here or in the system's prompt, the invite stays away until the app starts again. */
let declined = false;

/** The Notificações tab's invite to turn push on for this phone, with Perfil's flow. */
export function PushInvite() {
  const colors = useColors();
  const { device, busy, error, activate, openSettings } = usePushDevice();
  const [hidden, setHidden] = useState(declined);

  if (hidden || device?.status !== 'off') return null;

  const decline = () => {
    declined = true;
    setHidden(true);
  };
  const turnOn = async () => {
    const next = await activate();
    // "On" hides the invite by itself; anything else that came back from the prompt is a refusal.
    if (next && next.status !== 'on') decline();
  };
  const blocked = !device.canAsk;
  const button = (label: string, onPress: () => void, primary: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: busy && primary, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      hitSlop={{ top: 2, bottom: 2 }}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: primary ? 0 : 8, opacity: busy ? 0.5 : 1 }}
    >
      <Text style={{ color: primary ? colors.brandInk : colors.mutedForeground, fontSize: 15, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View accessibilityLabel="Convite para ativar as notificações" style={{ gap: 4, padding: 14, paddingBottom: 4, borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.md, backgroundColor: colors.card }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>Ativar as notificações neste aparelho?</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>
        {blocked
          ? 'Estão desligadas nos ajustes do aparelho. Permita as notificações do Lume e volte aqui.'
          : 'Receba os avisos do Lume neste aparelho, mesmo com o app fechado.'}
      </Text>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {blocked
          ? button('Abrir os ajustes', openSettings, true)
          : button(busy ? 'Aguarde…' : 'Ativar', () => void turnOn(), true)}
        {button('Agora não', decline, false)}
      </View>
    </View>
  );
}
