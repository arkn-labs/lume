import { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { ArtifactVersion, LumeDocument } from '@k5/contracts/documents/artifacts';
import { dateTime, QuietButton, useAction } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { listVersions, restoreVersion } from '@/lib/documents';
import { useColors } from '@/lib/theme';

/**
 * The document's saved versions, as the web's Versões list: each one says when it was saved, and an older one can
 * be restored, which saves its text as a new current version, so nothing is lost.
 */
export function DocumentVersions({ document, restored }: { document: Pick<LumeDocument, 'id' | 'version'>; restored: (version: number) => void }) {
  const colors = useColors();
  const [versions, setVersions] = useState<ArtifactVersion[] | null>(null);
  const [error, setError] = useState('');
  const action = useAction();

  const load = useCallback(async () => {
    setError('');
    try { setVersions(await listVersions(document.id)); }
    catch (cause) { setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível listar as versões.'); }
  }, [document.id]);
  // The current version changes after a restore, so the list is read again with it.
  useEffect(() => { void load(); }, [load, document.version]);

  function restore(version: number) {
    Alert.alert(`Restaurar a versão ${version}?`, `O texto da versão ${version} vira a versão atual. A versão ${document.version} continua no histórico.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Restaurar', onPress: () => void action.run(async () => { await restoreVersion(document.id, version); restored(version); }) },
    ]);
  }

  if (!versions) {
    return error ? (
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text>
        <QuietButton label="Tentar novamente" onPress={() => void load()} />
      </View>
    ) : <Text accessibilityRole="progressbar" style={{ color: colors.mutedForeground, fontSize: 15 }}>Carregando versões…</Text>;
  }
  return (
    <View style={{ gap: 4 }}>
      {action.error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{action.error}</Text> : null}
      {versions.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Nenhuma versão registrada.</Text> : null}
      {versions.map(item => (
        <View key={item.version} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.foreground, fontSize: 16 }}>Versão {item.version}{item.version === document.version ? ' · atual' : ''}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{dateTime(item.createdAt)}</Text>
          </View>
          {item.version !== document.version ? <QuietButton bare label="Restaurar" disabled={action.pending} onPress={() => restore(item.version)} /> : null}
        </View>
      ))}
    </View>
  );
}
