import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { exportOfficeData } from '@/lib/profile';
import { useColors } from '@/lib/theme';

/**
 * The web's "Seus dados" → "Exportar dados": the office's ZIP is downloaded to the phone and handed to the share
 * sheet, so the person saves it where they keep their files. Asking for the account's exclusion stays below, on the web.
 */
export function DataSection() {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  async function exportData() {
    setBusy(true);
    setFailure('');
    try {
      await openWithAnotherApp(await exportOfficeData(), 'application/zip');
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError && cause.status ? cause.message : 'Não foi possível exportar os dados. Confira a internet e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Seus dados</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>
          Um arquivo ZIP com clientes, casos, agenda, honorários, conversas e documentos do Lume, além do original de cada documento do Cofre. Pode levar alguns minutos em um acervo grande.
        </Text>
      </View>
      <QuietButton label={busy ? 'Preparando a exportação…' : 'Exportar dados'} disabled={busy} onPress={() => void exportData()} />
      {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
    </View>
  );
}
