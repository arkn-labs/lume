import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { InstructionList } from '@k5/contracts/agent-instructions';
import type { KnowledgeSettings } from '@k5/contracts/agent-knowledge';
import type { TemplateSettings } from '@k5/contracts/agent-templates';
import { AlertText } from '@/components/alert-text';
import { PrimaryButton } from '@/components/primary-button';
import { InstructionRules } from '@/components/profile/instruction-rules';
import { KnowledgeSection } from '@/components/profile/knowledge-section';
import { TemplateSection } from '@/components/profile/template-section';
import { ApiRequestError } from '@/lib/api';
import { getInstructions } from '@/lib/instructions';
import { getKnowledge } from '@/lib/knowledge';
import { getTemplates } from '@/lib/templates';
import { useColors } from '@/lib/theme';

/** What the screen loads up front, one entry per block, as the web's page does. */
type Settings = { rules: InstructionList; knowledge: KnowledgeSettings; templates: TemplateSettings };

async function loadSettings(): Promise<Settings> {
  const [rules, knowledge, templates] = await Promise.all([getInstructions(), getKnowledge(), getTemplates()]);
  return { rules, knowledge, templates };
}

/** Perfil → Personalizar Lume: how the Lume writes and works for the person and the office. */
export default function PersonalizeLumeScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [generation, setGeneration] = useState(0);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setSettings(await loadSettings());
      setGeneration(current => current + 1);
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar as configurações do Lume.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  if (!settings && !error) return <ActivityIndicator accessibilityLabel="Carregando…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!settings) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  return (
    // The screen sits under the stack's header, so the keyboard's overlap is measured from below it: without the
    // header's height as the offset, the keyboard covered Título and Regra of Nova regra and Editar on Android.
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 + bottom, gap: 32 }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>
        Ensine o Lume a escrever e a trabalhar como o seu escritório: as regras de redação, os documentos que ele deve conhecer e o Word com o seu timbrado. O que você define aqui vale para as suas conversas e para os documentos que o Lume produz.
      </Text>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      <InstructionRules key={`rules-${generation}`} initial={settings.rules} />
      <KnowledgeSection key={`knowledge-${generation}`} initial={settings.knowledge} />
      <TemplateSection key={`templates-${generation}`} initial={settings.templates} />
    </ScrollView>
    </KeyboardAvoidingView>
  );
}
