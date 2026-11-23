import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import type { LumeDocument, PublicationPreview } from '@k5/contracts/documents/artifacts';
import type { VaultCase } from '@k5/contracts/vault-case';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listCases } from '@/lib/cases';
import { listFolders, publish, reviewPublication, type CaseFolder } from '@/lib/documents';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const failure = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

function Choice({ label, selected = false, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1,
        borderColor: selected ? colors.brand : colors.border, backgroundColor: pressed ? colors.accent : colors.card })}>
      <Text numberOfLines={2} style={{ color: colors.foreground, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * "Publicar no caso", as the web's dialog: the case and the folder, then the exact copy to review, and only the
 * confirmation shares it. The private document and its conversation stay the person's.
 */
export function PublishDocument({ document, back, published }: { document: Pick<LumeDocument, 'id' | 'version'>; back: () => void; published: (message: string) => void }) {
  const colors = useColors();
  const [cases, setCases] = useState<VaultCase[] | null>(null);
  const [chosen, setChosen] = useState<VaultCase | null>(null);
  const [path, setPath] = useState<CaseFolder[]>([]);
  const [folders, setFolders] = useState<CaseFolder[] | null>(null);
  const [preview, setPreview] = useState<PublicationPreview | null>(null);
  const [error, setError] = useState('');
  const action = useAction();
  const folderId = path.at(-1)?.id ?? null;

  useEffect(() => {
    let live = true;
    listCases().then(found => { if (live) setCases(found); }, cause => { if (live) setError(failure(cause, 'Não foi possível carregar os casos.')); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    setFolders(null);
    listFolders(chosen.id, folderId).then(found => { if (live) setFolders(found); }, cause => { if (live) setError(failure(cause, 'Não foi possível carregar as pastas.')); });
    return () => { live = false; };
  }, [chosen, folderId]);

  const target = chosen ? { caseId: chosen.id, folderId } : null;
  const review = () => target && void action.run(async () => { setPreview(await reviewPublication(document, target)); });
  const confirm = () => target && preview && void action.run(async () => {
    await publish(document, preview, target);
    published(`Cópia publicada em ${preview.destination}.`);
  });

  const header = (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 20, fontWeight: '600' }}>Publicar no caso</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>Uma cópia será compartilhada. O documento original e a conversa continuam particulares.</Text>
    </View>
  );

  if (preview) {
    return (
      <View style={{ gap: 12 }}>
        {header}
        <Text style={{ color: colors.foreground, fontSize: 15 }}>Destino: {preview.destination}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{preview.audience}</Text>
        {preview.releaseUncertain ? <Text style={{ color: colors.brandInk, fontSize: 14, lineHeight: 20 }}>
          Este documento foi gerado pelo Lume. Confira o conteúdo: ao liberar, quem participa do caso poderá ler esta cópia.
        </Text> : null}
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Versão particular {preview.artifactVersion}</Text>
        <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: '600' }}>{preview.title}</Text>
        <ScrollView nestedScrollEnabled style={{ maxHeight: 320, borderWidth: 1, borderColor: colors.border, borderRadius: 8 }} contentContainerStyle={{ padding: 12 }}>
          <Text selectable style={{ color: colors.foreground, fontSize: 14, lineHeight: 20, fontFamily: 'serif' }}>{preview.content}</Text>
        </ScrollView>
        <ActionResult error={action.error} notice="" />
        <PrimaryButton label="Confirmar publicação" busyLabel="Publicando…" busy={action.pending} onPress={confirm} />
        <QuietButton label="Voltar" disabled={action.pending} onPress={() => setPreview(null)} />
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {header}
      <QuietButton bare label="Cancelar" disabled={action.pending} onPress={back} />
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      {!chosen ? <>
        <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>Caso</Text>
        {!cases && !error ? <ActivityIndicator accessibilityLabel="Carregando casos…" color={colors.brand} /> : null}
        {cases?.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Você ainda não participa de um caso.</Text> : null}
        {cases?.map(item => <Choice key={item.id} label={item.name} onPress={() => { setError(''); setChosen(item); setPath([]); }} />)}
      </> : <>
        <Choice label={`Caso: ${chosen.name}`} selected onPress={() => { setChosen(null); setPath([]); }} />
        <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>Pasta de destino</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <QuietButton bare label="Raiz do caso" onPress={() => setPath([])} />
          {path.map((folder, index) => <QuietButton bare key={folder.id} label={`› ${folder.name}`} onPress={() => setPath(path.slice(0, index + 1))} />)}
        </View>
        {!folders ? <ActivityIndicator accessibilityLabel="Carregando pastas…" color={colors.brand} /> : null}
        {folders?.map(folder => <Choice key={folder.id} label={folder.name} onPress={() => setPath([...path, folder])} />)}
        {folders?.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Nenhuma subpasta neste destino.</Text> : null}
        <ActionResult error={action.error} notice="" />
        <PrimaryButton label={`Revisar publicação em ${path.at(-1)?.name ?? 'Raiz do caso'}`} busyLabel="Preparando…" busy={action.pending} disabled={!folders} onPress={review} />
      </>}
    </View>
  );
}
