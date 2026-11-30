import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import type { WorkingMemoryView } from '@k5/contracts/memory-entries';
import { AlertText } from '@/components/alert-text';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { MemoryNote } from '@/components/profile/memory-note';
import { ApiRequestError } from '@/lib/api';
import { clearMemory, getMemory } from '@/lib/memory';
import { useColors } from '@/lib/theme';

const when = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

const emptyView = (view: WorkingMemoryView): WorkingMemoryView => ({ ...view, createdAt: null, updatedAt: null, lastChangeBy: null, sections: [], entryCount: 0 });

/** Perfil → Memória do Lume: everything the Lume kept about the person in this office, to read, correct or erase. */
export default function MemoryScreen() {
  const colors = useColors();
  const [view, setView] = useState<WorkingMemoryView | null>(null);
  const [inferred, setInferred] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [clearing, setClearing] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await getMemory();
      setView(next.memory);
      setInferred(next.inferred);
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar a memória.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function refresh() {
    setRefreshing(true);
    setEditing(null);
    await load();
    setRefreshing(false);
  }

  const changed = (next: WorkingMemoryView, message: string) => { setView(next); setEditing(null); setNotice(message); };

  async function clear() {
    setClearing(true);
    setNotice('');
    try {
      await clearMemory();
      setView(current => current && emptyView(current));
      setInferred([]);
      setEditing(null);
      setNotice('A memória do Lume foi apagada.');
    } catch (cause) {
      setNotice(cause instanceof ApiRequestError ? cause.message : 'Não foi possível apagar a memória.');
    } finally {
      setClearing(false);
    }
  }

  function confirmClear() {
    Alert.alert('Apagar toda a memória do Lume?', 'O Lume esquece tudo o que anotou e concluiu sobre você neste escritório. Isso não pode ser desfeito. Suas conversas e documentos não são apagados.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar tudo', style: 'destructive', onPress: () => void clear() },
    ]);
  }

  if (!view && !error) return <ActivityIndicator accessibilityLabel="Carregando a memória…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!view) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const empty = view.entryCount === 0;
  const muted = { color: colors.mutedForeground, fontSize: 14, lineHeight: 20 };
  const heading = { color: colors.foreground, fontSize: 17, fontWeight: '600' as const };
  const card = { borderRadius: tokens.radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 4 };
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 32 }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      <Text style={muted}>O que o Lume guardou sobre você e o seu jeito de trabalhar, para não perguntar de novo a cada conversa. Só você vê esta memória, e ela vale para este escritório.</Text>

      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={heading}>O que o Lume anotou</Text>
        <Text style={muted}>Preferências, atuação e pedidos para lembrar. O Lume lê estas anotações antes de responder. Corrija o que estiver errado ou apague o que não deve mais valer.</Text>
        {!empty && view.updatedAt ? (
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
            {view.entryCount.toLocaleString('pt-BR')} {view.entryCount === 1 ? 'anotação' : 'anotações'} · atualizada em {when.format(new Date(view.updatedAt))}
            {view.lastChangeBy ? ` ${view.lastChangeBy === 'person' ? 'por você' : 'pelo Lume'}` : ''}
          </Text>
        ) : null}
        {empty ? (
          <View style={{ ...card, padding: 16, gap: 6 }}>
            <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>O Lume ainda não anotou nada</Text>
            <Text style={muted}>Conforme vocês conversam, o Lume guarda o que ajuda nas próximas conversas: como você prefere as respostas, em que área atua, o que pediu para lembrar. Você também pode pedir direto, como “lembre que prefiro respostas curtas”. Tudo aparece aqui, e você edita ou apaga quando quiser.</Text>
          </View>
        ) : view.sections.map(section => (
          <View key={section.entries[0].id} style={{ gap: 6 }}>
            {section.heading ? <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '500' }}>{section.heading}</Text> : null}
            <View style={card}>
              {section.entries.map(entry => (
                <MemoryNote key={`${view.version}:${entry.id}`} entry={entry} version={view.version} editing={editing === entry.id}
                  onEdit={() => { setEditing(entry.id); setNotice(''); }} onCancel={() => setEditing(null)} onChanged={changed} />
              ))}
            </View>
          </View>
        ))}
        {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
      </View>

      {inferred.length > 0 ? (
        <View style={{ gap: 12 }}>
          <Text accessibilityRole="header" style={heading}>O que o Lume concluiu</Text>
          <Text style={muted}>Conclusões que o Lume tirou das suas conversas ao longo do tempo. São inferências e podem estar erradas. Elas não são editadas uma a uma: para tirá-las, apague toda a memória.</Text>
          <View style={card}>
            {inferred.map((line, index) => <Text key={index} style={{ color: colors.foreground, fontSize: 16, lineHeight: 22, paddingHorizontal: 12, paddingVertical: 8 }}>{line}</Text>)}
          </View>
        </View>
      ) : null}

      <View style={{ gap: 12 }}>
        <Text accessibilityRole="header" style={heading}>Apagar toda a memória</Text>
        <Text style={muted}>O Lume esquece as anotações e o que concluiu sobre você. Suas conversas e documentos continuam como estão, e o Lume volta a aprender do zero.</Text>
        <QuietButton label={clearing ? 'Apagando…' : 'Apagar toda a memória'} disabled={clearing || (empty && inferred.length === 0)} onPress={confirmClear} />
        {empty && inferred.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Não há nada para apagar.</Text> : null}
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
