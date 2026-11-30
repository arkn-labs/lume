import type { File } from 'expo-file-system';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fileKind } from '@k5/contracts/case-labels';
import { FileHistory } from '@/components/cases/file-history';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import type { VaultFileText } from '@k5/contracts/vault-case';
import { downloadCaseFile, fileText, openWithAnotherApp, viewOf } from '@/lib/case-files';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** Text above this size opens in another app: a long file on one screen is slow and hard to read. */
const MAX_TEXT_BYTES = 512 * 1024;

type Shown = { local: File; text?: string };

/** Where a passage sits in the original, as the server keeps it ("página:3"), in the words a person reads: "Página 3". */
const passagePlace = (reference: string) => {
  const place = reference.replace(':', ' ').trim();
  return place.charAt(0).toLocaleUpperCase('pt-BR') + place.slice(1);
};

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

  // What cannot be shown on this screen (a PDF, a Word file, a text too long for it) comes with its extracted text,
  // which loads apart from the download: a slow or failed download does not hold the text back.
  const [extracted, setExtracted] = useState<VaultFileText | 'unavailable' | null>(null);
  const needsText = view === 'other' || (view === 'text' && shown !== null && shown.text === undefined);
  useEffect(() => {
    if (!needsText) return;
    let live = true;
    setExtracted(null);
    fileText(id).then(text => { if (live) setExtracted(text); }, () => { if (live) setExtracted('unavailable'); });
    return () => { live = false; };
  }, [id, needsText]);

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
  const downloading = !shown && !error;
  // An image or a text shows from the downloaded copy, so they wait for it; the extracted text does not.
  if (view !== 'other' && downloading) return <>{title}<ActivityIndicator accessibilityLabel="Baixando o arquivo…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (view !== 'other' && !shown) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Baixando…" onPress={() => void load()} />
      </View>
    );
  }
  const outside = (
    // The button sits at the bottom of the screen, so it keeps clear of the phone's navigation bar.
    <View style={{ padding: 16, paddingBottom: 16 + insets.bottom, gap: 8 }}>
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      {shown ? <PrimaryButton label="Abrir com outro app" busyLabel="Abrindo…" onPress={() => void openOutside()} />
        : <PrimaryButton label="Baixar o original de novo" busyLabel="Baixando o original…" busy={downloading} onPress={() => void load()} />}
    </View>
  );
  if (view === 'image' && shown) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {title}
        <Image accessibilityLabel={name} source={{ uri: shown.local.uri }} resizeMode="contain" style={{ flex: 1 }} />
        {outside}
      </View>
    );
  }
  if (shown && shown.text !== undefined) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {title}
        <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16 }}>
          <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>{shown.text}</Text>
          <FileHistory documentId={id} />
        </ScrollView>
        {outside}
      </View>
    );
  }
  // A PDF or a Word file: the phone's viewer shows the original; here, the text the Lume extracted from it, as the web's page.
  const note = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>{text}</Text>;
  const state = extracted === null ? <ActivityIndicator accessibilityLabel="Carregando o texto extraído…" color={colors.brand} style={{ alignSelf: 'flex-start' }} />
    // A server from before this route, or a failure: the screen says what it always said.
    : extracted === 'unavailable' ? note(`${fileKind({ mimeType, name })}: abra no visualizador do aparelho.`)
    : extracted.status === 'failed' ? <AlertText style={{ color: colors.destructive, fontSize: 15 }}>{extracted.errorMessage ?? 'Não foi possível processar este arquivo.'}</AlertText>
    : extracted.status !== 'ready' ? note('Arquivo em processamento. O original está disponível para abrir.')
    : extracted.passages.length ? null : note('Este arquivo não possui texto extraído. Consulte o original.');
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <FlatList contentInsetAdjustmentBehavior="automatic"
        data={extracted && extracted !== 'unavailable' && extracted.status === 'ready' ? extracted.passages : []}
        keyExtractor={passage => passage.id}
        contentContainerStyle={{ padding: 16, gap: 20 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Texto extraído</Text>
            {state}
          </View>
        }
        ListFooterComponent={<FileHistory documentId={id} />}
        renderItem={({ item }) => (
          <View style={{ gap: 6 }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{passagePlace(item.reference)}</Text>
            <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 24 }}>{item.content}</Text>
          </View>
        )}
      />
      {outside}
    </View>
  );
}
