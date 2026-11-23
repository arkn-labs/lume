import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/text';
import type { VaultCase, VaultFile } from '@k5/contracts/vault-case';
import { ChoiceField } from '@/components/choice-field';
import { QuietButton } from '@/components/portal/portal-kit';
import { listCases } from '@/lib/cases';
import { googleError, listReadyCaseFiles, uploadMailFile, type MailAttachment } from '@/lib/google';
import { pickFiles } from '@/lib/pick-file';
import { useColors } from '@/lib/theme';

type Props = {
  attachments: MailAttachment[];
  disabled: boolean;
  onChange: (attachments: MailAttachment[]) => void;
  onError: (message: string) => void;
  /** True while a file goes to the server, so the editor holds Enviar until it is attached. */
  onBusy: (busy: boolean) => void;
};

const NO_CHOICE = '';

/**
 * The web editor's Anexos: the list with Remover, "Anexar arquivo" (camera, photos or files of the phone, each sent to
 * the server first) and "Anexar do Cofre" (a case, then one of its ready documents).
 */
export function MailAttachments({ attachments, disabled, onChange, onError, onBusy }: Props) {
  const colors = useColors();
  const [uploading, setUploading] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [caseId, setCaseId] = useState(NO_CHOICE);
  const [files, setFiles] = useState<VaultFile[] | null>(null);
  const [documentId, setDocumentId] = useState(NO_CHOICE);
  const [vaultError, setVaultError] = useState('');

  useEffect(() => {
    if (!vaultOpen || cases) return;
    let active = true;
    listCases().then(list => { if (active) setCases(list); })
      .catch(cause => { if (active) setVaultError(googleError(cause, 'Não foi possível carregar os casos.')); });
    return () => { active = false; };
  }, [vaultOpen, cases]);

  useEffect(() => {
    if (!caseId) return;
    let active = true;
    setFiles(null); setVaultError('');
    listReadyCaseFiles(caseId).then(list => { if (active) setFiles(list); })
      .catch(cause => { if (active) setVaultError(googleError(cause, 'Não foi possível carregar os arquivos.')); });
    return () => { active = false; };
  }, [caseId]);

  async function attachFile() {
    const picked = await pickFiles();
    if (typeof picked === 'string') { onError(picked); return; }
    if (!picked.length) return;
    setUploading(true); onBusy(true); onError('');
    const added: MailAttachment[] = [];
    try {
      for (const file of picked) added.push(await uploadMailFile(file));
    } catch (cause) {
      onError(googleError(cause, 'Não foi possível anexar o arquivo.'));
    } finally {
      if (added.length) onChange([...attachments, ...added]);
      setUploading(false); onBusy(false);
    }
  }

  function attachDocument() {
    const file = files?.find(item => item.id === documentId);
    if (!file) return;
    onChange([...attachments, { kind: 'vault', documentId: file.id, name: file.name }]);
    setVaultOpen(false); setDocumentId(NO_CHOICE);
  }

  const locked = disabled || uploading;
  const caseOptions = [{ value: NO_CHOICE, label: 'Escolha um caso' }, ...(cases ?? []).map(item => ({ value: item.id, label: item.name }))];
  const documentOptions = [{ value: NO_CHOICE, label: files && !files.length ? 'Nenhum documento pronto neste caso' : 'Escolha um documento' },
    ...(files ?? []).map(item => ({ value: item.id, label: item.name }))];

  return (
    <View style={{ gap: 12 }}>
      {attachments.length ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '600' }}>Anexos</Text>
          {attachments.map((item, index) => (
            <View key={`${item.kind}-${index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 14 }}>{item.name}</Text>
              <QuietButton bare label="Remover" accessibilityLabel={`Remover ${item.name}`} disabled={locked}
                onPress={() => onChange(attachments.filter((_, position) => position !== index))} />
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><QuietButton label={uploading ? 'Anexando…' : 'Anexar arquivo'} disabled={locked} onPress={() => void attachFile()} /></View>
        <View style={{ flex: 1 }}><QuietButton label="Anexar do Cofre" disabled={locked} onPress={() => setVaultOpen(open => !open)} /></View>
      </View>
      {vaultOpen ? (
        <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
          {cases ? <ChoiceField label="Caso" value={caseId} options={caseOptions} onChange={value => { setCaseId(value); setDocumentId(NO_CHOICE); }} />
            : !vaultError ? <ActivityIndicator accessibilityLabel="Carregando casos…" color={colors.brand} /> : null}
          {caseId ? (files ? <ChoiceField label="Documento" value={documentId} options={documentOptions} onChange={setDocumentId} />
            : !vaultError ? <ActivityIndicator accessibilityLabel="Carregando arquivos…" color={colors.brand} /> : null) : null}
          {vaultError ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14 }}>{vaultError}</Text> : null}
          <QuietButton label="Adicionar documento" disabled={locked || !documentId} onPress={attachDocument} />
        </View>
      ) : null}
    </View>
  );
}
