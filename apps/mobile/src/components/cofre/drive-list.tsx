import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { ago } from '@k5/contracts/case-labels';
import type { DriveFolderEntry, DriveItem, DriveListing, DriveTab } from '@k5/contracts/drive';
import { folderMeta, itemNote, itemPlace, showsItemPlace } from '@k5/contracts/drive-labels';
import { AlertText } from '@/components/alert-text';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listDrive } from '@/lib/drive';
import { filterListing } from '@/lib/drive-search';
import { useColors } from '@/lib/theme';

/** The tabs this list draws; Casos keeps its own list with a search. */
export type DriveListTab = Exclude<DriveTab, 'casos'>;

const failureOf = (cause: unknown) => (cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar o Cofre.');
const kindLabels: Record<DriveItem['kind'], string> = { file: 'Arquivo', 'lume-document': 'Documento do Lume', 'case-page': 'Nota' };
const emptyLines: Record<DriveListTab, string> = {
  'meu-drive': 'Nada aqui ainda.',
  compartilhados: 'Nada foi compartilhado com você ainda.',
  recentes: 'Nada recente ainda.',
};
const itemKey = (item: DriveItem) => `${item.kind}:${item.id}`;

/** Opens an item where the app reads it: a file, a Lume document or a note of a case. */
function openItem(item: DriveItem) {
  if (item.kind === 'file') return router.push({ pathname: '/arquivo/[id]', params: { id: item.id, name: item.title, mimeType: item.mediaType ?? '' } });
  if (item.kind === 'lume-document') return router.push({ pathname: '/documento/[id]', params: { id: item.id } });
  if (item.caseId) router.push({ pathname: '/pagina/[id]', params: { id: item.id, caso: item.caseId } });
}

/** The items of the pages read so far, each once: one that changed between two reads may come back on a later page. */
function withPage(listing: DriveListing, page: DriveListing): DriveListing {
  const seen = new Set(listing.items.map(itemKey));
  return { ...listing, items: [...listing.items, ...page.items.filter(item => !seen.has(itemKey(item)))], hasMore: page.hasMore, nextCursor: page.nextCursor };
}

type IconName = Parameters<typeof Icon>[0]['name'];

function Row({ icon, title, detail, when, label, onPress }: { icon: IconName; title: string; detail: string; when?: string; label: string; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={icon} color={colors.mutedForeground} size={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{title}</Text>
        <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
      </View>
      {when ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{when}</Text> : null}
    </Pressable>
  );
}

const caseIcon: IconName = { ios: 'briefcase', android: 'work' };
const folderIcon: IconName = { ios: 'folder', android: 'folder' };
const fileIcon: IconName = { ios: 'doc', android: 'insert_drive_file' };
const textIcon: IconName = { ios: 'doc.text', android: 'description' };

/**
 * One tab of the Cofre as `GET /api/drive` lists it: the cases and folders, then the files, the Lume documents and
 * the notes, newest first. Only the Cofre tab opens folders; the trail above the list leads back. `query` is the page's
 * "Procurar aqui", which narrows what is loaded by name, as on the web.
 */
export function DriveList({ tab, query }: { tab: DriveListTab; query: string }) {
  const colors = useColors();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [listing, setListing] = useState<DriveListing | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // An answer for a folder the person already left is dropped.
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    setError('');
    try {
      const first = await listDrive(tab, folderId);
      if (current === request.current) setListing(first);
    } catch (cause) {
      if (current === request.current) setError(failureOf(cause));
    }
  }, [tab, folderId]);
  // Read again each time the Cofre comes back, so a case just created or a file just sent is already in the list.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function enter(next: string | null) {
    setListing(null);
    setFolderId(next);
  }

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function more() {
    if (!listing?.nextCursor) return;
    const current = request.current;
    setLoadingMore(true);
    try {
      const page = await listDrive(tab, folderId, listing.nextCursor);
      if (current === request.current) setListing(shown => (shown ? withPage(shown, page) : shown));
    } catch (cause) {
      if (current === request.current) setError(failureOf(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  if (!listing && !error) return <ActivityIndicator accessibilityLabel="Carregando o Cofre…" color={colors.brand} style={{ flex: 1 }} />;
  if (!listing) {
    return (
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 8, gap: 16 }}>
        <AlertText style={{ color: colors.foreground, fontSize: 16 }}>{error}</AlertText>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>{text}</Text>;
  const folderRow = (entry: DriveFolderEntry) => {
    const isCase = entry.kind === 'case';
    return <Row key={`${entry.kind}:${entry.id}`} icon={isCase ? caseIcon : folderIcon} title={entry.name} detail={folderMeta(entry)}
      label={`${isCase ? 'Caso' : 'Pasta'} ${entry.name}, ${folderMeta(entry)}`}
      onPress={() => (isCase ? router.push({ pathname: '/casos/[id]', params: { id: entry.id } }) : enter(entry.id))} />;
  };
  const itemRow = (item: DriveItem) => {
    const detail = [showsItemPlace(tab) ? itemPlace(item, tab) : kindLabels[item.kind], itemNote(item)].filter(Boolean).join(' · ');
    const when = ago(item.updatedAt);
    // A note of a case the person does not see has nowhere to open.
    const opens = item.kind !== 'case-page' || Boolean(item.caseId);
    return <Row key={itemKey(item)} icon={item.kind === 'file' ? fileIcon : textIcon} title={item.title} detail={detail} when={when}
      label={`${item.title}, ${detail}, ${when}`} onPress={opens ? () => openItem(item) : undefined} />;
  };
  const trail = [{ id: null as string | null, name: 'Cofre' }, ...listing.path];
  const nothing = !listing.folders.length && !listing.items.length;
  const shown = filterListing(listing, query);
  const unmatched = !nothing && !shown.folders.length && !shown.items.length;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {tab === 'meu-drive' ? (
        <View style={{ flexDirection: 'row', paddingHorizontal: 12 }}>
          <QuietButton bare label="Documentos do Lume" onPress={() => router.push('/documentos')} />
        </View>
      ) : null}
      {listing.path.length ? (
        <View accessibilityLabel="Caminho da pasta" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 12 }}>
          {trail.map((crumb, index) => {
            const here = index === trail.length - 1;
            return (
              <View key={crumb.id ?? 'root'} style={{ flexDirection: 'row', alignItems: 'center' }}>
                {index ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>›</Text> : null}
                {here
                  ? <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '500', paddingHorizontal: 4 }}>{crumb.name}</Text>
                  : <QuietButton bare label={crumb.name} accessibilityLabel={`Voltar para ${crumb.name}`} onPress={() => enter(crumb.id)} />}
              </View>
            );
          })}
        </View>
      ) : null}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingTop: 8 }}>{error}</AlertText> : null}
      {nothing ? <Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{listing.path.length ? 'Esta pasta está vazia.' : emptyLines[tab]}</Text> : null}
      {unmatched ? <Text style={{ color: colors.mutedForeground, fontSize: 16, padding: 24, textAlign: 'center' }}>{listing.nextCursor ? 'Nada com esse nome entre os arquivos carregados.' : 'Nada com esse nome aqui.'}</Text> : null}
      {shown.folders.length ? <>{heading('Pastas')}{shown.folders.map(folderRow)}</> : null}
      {shown.items.length ? <>{heading('Arquivos')}{shown.items.map(itemRow)}</> : null}
      {listing.nextCursor ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <QuietButton label={loadingMore ? 'Carregando…' : 'Carregar mais'} disabled={loadingMore} onPress={() => void more()} />
        </View>
      ) : null}
    </ScrollView>
  );
}
