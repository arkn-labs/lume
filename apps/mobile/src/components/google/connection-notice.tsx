import { View } from 'react-native';
import { Text } from '@/components/text';
import { QuietButton } from '@/components/portal/portal-kit';
import { connectionMessage, openIntegrations, type GoogleModule, type GoogleStatus } from '@/lib/google';
import { useColors } from '@/lib/theme';

/** The web's GoogleConnectionNotice: why the module cannot be used yet, and "Abrir Integrações", which opens the site. */
export function ConnectionNotice({ status, module }: { status: GoogleStatus; module: GoogleModule }) {
  const colors = useColors();
  const message = connectionMessage(status, module);
  if (!message) return null;
  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{message}</Text>
      {status.configured ? <QuietButton label="Abrir Integrações" onPress={() => void openIntegrations()} /> : null}
    </View>
  );
}
