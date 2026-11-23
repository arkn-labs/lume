import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import type { ActivityEntry } from '@k5/contracts/office/display';
import { QuietButton } from '@/components/portal/portal-kit';
import { documentHistory } from '@/lib/office';
import { useColors } from '@/lib/theme';

/** The office's time, as the web's page and Atividade show it, whatever the phone's zone. */
const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

/**
 * The web's "Histórico deste documento": who opened, downloaded or changed the file, the newest first. It shows only
 * when there is something to show, as on the web; a failure to read it leaves the reader as it was.
 */
export function FileHistory({ documentId }: { documentId: string }) {
  const colors = useColors();
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  useEffect(() => {
    let live = true;
    documentHistory(documentId).then(history => { if (live) setEntries(history); }, () => undefined);
    return () => { live = false; };
  }, [documentId]);

  if (!entries.length) return null;
  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 20, marginTop: 12 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Histórico deste documento</Text>
      {entries.map(entry => (
        <View key={entry.id} accessible style={{ gap: 2 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>{entry.actor} {entry.line}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{when.format(new Date(entry.occurredAt))}</Text>
        </View>
      ))}
      <QuietButton bare label="Ver toda a atividade" onPress={() => router.push({ pathname: '/escritorio', params: { visao: 'activity' } })} />
    </View>
  );
}
