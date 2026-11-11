import type { File } from 'expo-file-system';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fileKind } from '@k5/contracts/case-labels';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { downloadCaseFile, openWithAnotherApp, viewOf } from '@/lib/case-files';
import { useColors } from '@/lib/theme';

/** Text above this size opens in another app: a long file on one screen is slow and hard to read. */
const MAX_TEXT_BYTES = 512 * 1024;

type Shown = { local: File; text?: string };

const failure = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

/** A file of a case: images and text on this screen, the rest in the phone's own viewer. */
export default function FileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { id, name, mimeType } = useLocalSearchParams<{ id: string; name: string; mimeType: string }>();
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState('');
  const view = viewOf({ mimeType });

  const load = useCallback(async () => {
    setError('');
    try {
      const local = await downloadCaseFile({ id, name });
      const readable = view === 'text' && (local.size ?? 0) <= MAX_TEXT_BYTES;
      setShown({ local, text: readable ? await local.text() : undefined });
    } catch (cause) {
      setError(failure(cause, 'Não foi possível abrir o arquivo.'));
    }
  }, [id, name, view]);
  useEffect(() => { void load(); }, [load]);

  async function openOutside() {
    if (!shown) return;
    setError('');
    try {
      await openWithAnotherApp(shown.local, mimeType);
    } catch (cause) {
      setError(failure(cause, 'Não foi possível abrir em outro app.'));
    }
  }

  const title = <Stack.Screen options={{ title: name }} />;
  if (!shown && !error) return <>{title}<ActivityIndicator accessibilityLabel="Baixando o arquivo…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (!shown) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
        <PrimaryButton label="Tentar novamente" busyLabel="Baixando…" onPress={() => void load()} />
      </View>
    );
  }
  const outside = (
    // The button sits at the bottom of the screen, so it keeps clear of the phone's navigation bar.
    <View style={{ padding: 16, paddingBottom: 16 + insets.bottom, gap: 8 }}>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
      <PrimaryButton label="Abrir com outro app" busyLabel="Abrindo…" onPress={() => void openOutside()} />
    </View>
  );
  if (view === 'image') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {title}
        <Image accessibilityLabel={name} source={{ uri: shown.local.uri }} resizeMode="contain" style={{ flex: 1 }} />
        {outside}
      </View>
    );
  }
  if (shown.text !== undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {title}
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>{shown.text}</Text>
        </ScrollView>
        {outside}
      </View>
    );
  }
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      {title}
      <Text style={{ color: colors.mutedForeground, fontSize: 16, paddingHorizontal: 16, textAlign: 'center' }}>
        {fileKind({ mimeType, name })}: abra no visualizador do aparelho.
      </Text>
      {outside}
    </View>
  );
}
