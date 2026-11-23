import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { tokens } from '@k5/design-tokens';
import { Text } from '@/components/text';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { ProfilePartHead, ProfileSectionHead } from '@/components/profile/section-head';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { SERVER_URL } from '@/lib/config';
import { exportOfficeData } from '@/lib/profile';
import { useColors } from '@/lib/theme';

/**
 * The site's Perfil → Seus dados, where the deletion is asked for, confirmed with the password and cancelled.
 * The site does not scroll to the anchor yet and its sign-in drops the destination, so the text below says where to go.
 */
const DELETION_PAGE = `${SERVER_URL}/app/profile#profile-data`;

/**
 * The web's "Seus dados": the office's ZIP is downloaded to the phone and handed to the share sheet, so the person
 * saves it where they keep their files. Asking for the account's exclusion opens the site, where it is confirmed.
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

  function openDeletionPage() {
    WebBrowser.openBrowserAsync(DELETION_PAGE).catch(() => {
      Alert.alert('Não foi possível abrir o navegador', 'Abra o site do Lume no navegador e vá em Perfil → Seus dados.');
    });
  }

  return (
    <View style={{ gap: 18 }}>
      <ProfileSectionHead title="Seus dados">Baixe tudo o que o escritório guarda no Lume ou peça a exclusão da conta.</ProfileSectionHead>
      <View style={{ gap: 16 }}>
        <ProfilePartHead title="Exportar dados">
          Baixe um ZIP com clientes, casos, agenda, honorários, conversas e documentos do Lume, além do original de cada documento do Cofre. Pode levar alguns minutos em um acervo grande.
        </ProfilePartHead>
        <QuietButton label={busy ? 'Preparando a exportação…' : 'Exportar dados'} disabled={busy} onPress={() => void exportData()} />
        {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
      </View>
      <View style={{ gap: 16, paddingTop: 12 }}>
        <ProfilePartHead title="Excluir conta e escritório">
          Apaga clientes, casos, documentos, conversas e o acesso. Você terá 7 dias para cancelar. Registros de pagamento e de auditoria ficam guardados pelo prazo legal. Exporte antes o que quiser manter.
        </ProfilePartHead>
        <Pressable accessibilityRole="link" accessibilityHint="Abre o site do Lume no navegador" onPress={openDeletionPage}
          style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, borderRadius: tokens.radii.md, borderWidth: 1, borderColor: colors.input, backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Text style={{ color: colors.destructive, fontSize: 16, fontWeight: '500' }}>Excluir conta</Text>
        </Pressable>
        <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>
          A exclusão é pedida no site do Lume: no Perfil, role até Seus dados. Se o navegador pedir, entre com seu e-mail e senha e abra o Perfil.
        </Text>
      </View>
    </View>
  );
}
