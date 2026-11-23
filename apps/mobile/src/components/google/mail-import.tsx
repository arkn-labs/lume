import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/text';
import type { VaultCase } from '@k5/contracts/vault-case';
import { ChoiceField } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import type { MailMessage } from '@/lib/google';
import { useColors } from '@/lib/theme';

const NO_CASE = '';
const kilobytes = (size: number) => `${Math.ceil(size / 1024)} KB`;

type Props = {
  mail: MailMessage;
  /** Null while the office's cases load. */
  cases: VaultCase[] | null;
  caseId: string;
  onCase: (caseId: string) => void;
  busy: boolean;
  onImport: (messageId: string, partId: string) => void;
};

/**
 * The web reader's Anexos: "Importar para o caso" picks the case, and each file the Cofre can take gets "Importar",
 * held until a case is chosen.
 */
export function MailImport({ mail, cases, caseId, onCase, busy, onImport }: Props) {
  const colors = useColors();
  const options = [{ value: NO_CASE, label: 'Escolha um caso' }, ...(cases ?? []).map(item => ({ value: item.id, label: item.name }))];
  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
      <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '600' }}>Anexos</Text>
      {cases ? <ChoiceField label="Importar para o caso" value={caseId} options={options} onChange={onCase} />
        : <ActivityIndicator accessibilityLabel="Carregando casos…" color={colors.brand} />}
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>A cópia passa a seguir as permissões e a retenção do Cofre.</Text>
      {mail.attachments.map(file => (
        <View key={file.partId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 14 }}>📎 {file.filename} · {kilobytes(file.size)}</Text>
          {file.importable ? (
            <QuietButton bare label="Importar" accessibilityLabel={`Importar ${file.filename}`} disabled={busy || !caseId}
              onPress={() => onImport(mail.id, file.partId)} />
          ) : null}
        </View>
      ))}
    </View>
  );
}
