import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { ago, dayMonth } from '@k5/contracts/case-labels';
import { officeToday } from '@k5/contracts/case-task';
import type { DriveFolderEntry, DriveItem, DriveListing, DriveTab } from '@k5/contracts/drive';
import { casesByUrgency, folderStatus, itemNote, itemPlace, itemTone, showsItemPlace } from '@k5/contracts/drive-labels';
import { AlertText } from '@/components/alert-text';
import { CardGrid, FileCard, FolderTile, type StatusTone } from '@/components/cofre/drive-cards';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listDrive } from '@/lib/drive';
import { filterListing } from '@/lib/drive-search';
import { fileKind } from '@/lib/file-kind';
import { useColors } from '@/lib/theme';
import type { ItemView } from '@/lib/view-preference';
import { TAB_BAR_SCROLL } from '@/components/shell/glass-tabs';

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

function Row({ icon, title, detail, tone = 'muted', when, label, onPress }: { icon: IconName; title: string; detail: string; tone?: StatusTone; when?: string; label: string; onPress?: () => void }) {
  const colors = useColors();
  const detailColor = tone === 'danger' ? colors.destructive : tone === 'warning' ? colors.warningInk : tone === 'success' ? colors.successInk : colors.mutedForeground;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={icon} color={colors.mutedForeground} size={22} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16 }}>{title}</Text>
        <Text numberOfLines={1} style={{ color: detailColor, fontSize: 13, fontWeight: tone === 'muted' ? '400' : '500' }}>{detail}</Text>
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
 * "Procurar aqui", which narrows what is loaded by name, as on the web. `view` is the web's grid or list: gray tiles for
 * the cases and folders and thumbnail cards for the items, or rows.
 */
export function DriveList({ tab, query, view }: { tab: DriveListTab; query: string; view: ItemView }) {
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

  const today = officeToday();
  const openFolder = (entry: DriveFolderEntry) => (entry.kind === 'case' ? router.push({ pathname: '/casos/[id]', params: { id: entry.id } }) : enter(entry.id));
  const folderLabel = (entry: DriveFolderEntry, status: string) => `${entry.kind === 'case' ? 'Caso' : 'Pasta'} ${entry.name}, ${status}`;
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>{text}</Text>;
  const folderRow = (entry: DriveFolderEntry) => {
    const status = folderStatus(entry, today);
    return <Row key={`${entry.kind}:${entry.id}`} icon={entry.kind === 'case' ? caseIcon : folderIcon} title={entry.name} detail={status.text} tone={status.tone}
      label={folderLabel(entry, status.text)} onPress={() => openFolder(entry)} />;
  };
  const folderTile = (entry: DriveFolderEntry) => {
    const status = folderStatus(entry, today);
    return <FolderTile key={`${entry.kind}:${entry.id}`} isCase={entry.kind === 'case'} name={entry.name} status={status.text} tone={status.tone}
      label={folderLabel(entry, status.text)} onPress={() => openFolder(entry)} />;
  };
  // The web's card line: where it lives in Recentes and Compartilhados, otherwise who reads it or the day it changed.
  const itemCard = (item: DriveItem) => {
    const detail = showsItemPlace(tab) ? [itemPlace(item, tab), dayMonth(item.updatedAt)].join(', ') : itemNote(item) ?? dayMonth(item.updatedAt);
    const opens = item.kind !== 'case-page' || Boolean(item.caseId);
    return <FileCard key={itemKey(item)} kind={item.kind === 'file' ? fileKind(item.title, item.mediaType) : 'lume'} title={item.title} detail={detail}
      tone={itemTone(item)} label={`${item.title}, ${detail}`} onPress={opens ? () => openItem(item) : undefined} />;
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
  const cases = shown.folders.filter(entry => entry.kind === 'case');
  const folders = shown.folders.filter(entry => entry.kind !== 'case');
  const gridHeading = (text: string) => <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 20, letterSpacing: -0.3 }}>{text}</Text>;
  const grid = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 40 }}>
      {cases.length ? <View style={{ gap: 16 }}>{gridHeading('Casos')}<View style={{ gap: 12 }}>{(tab === 'meu-drive' ? casesByUrgency(cases) : cases).map(folderTile)}</View></View> : null}
      {folders.length ? <View style={{ gap: 16 }}>{gridHeading('Pastas')}<View style={{ gap: 12 }}>{folders.map(folderTile)}</View></View> : null}
      {shown.items.length ? <View style={{ gap: 16 }}>{gridHeading('Arquivos')}<CardGrid>{shown.items.map(itemCard)}</CardGrid></View> : null}
    </View>
  );

  return (
    <ScrollView {...TAB_BAR_SCROLL} contentContainerStyle={{ paddingBottom: 32 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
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
      {view === 'grid' ? grid : (
        <>
          {shown.folders.length ? <>{heading('Pastas')}{shown.folders.map(folderRow)}</> : null}
          {shown.items.length ? <>{heading('Arquivos')}{shown.items.map(itemRow)}</> : null}
        </>
      )}
      {listing.nextCursor ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <QuietButton label={loadingMore ? 'Carregando…' : 'Carregar mais'} disabled={loadingMore} onPress={() => void more()} />
        </View>
      ) : null}
    </ScrollView>
  );
}
