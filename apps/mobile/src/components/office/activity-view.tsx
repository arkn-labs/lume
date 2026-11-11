import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, SectionList, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '@k5/design-tokens';
import { auditCategories, auditCategoryLabels, auditOutcomeLabels, type ActivityEntry, type ActivityPage, type AuditCategory, type AuditOutcome } from '@k5/contracts/office/display';
import { SelectBox, type Option } from '@/components/choice-field';
import { Icon } from '@/components/icon';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { openWithAnotherApp } from '@/lib/case-files';
import { ANYONE, activityPage, exportActivity, type ActivityFilters } from '@/lib/office';
import { useColors } from '@/lib/theme';

// The web reads the trail in Brasília's time, whatever the device says, so both show the same days and hours.
const ZONE = 'America/Sao_Paulo';
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, day: '2-digit', month: '2-digit' });
const fullFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'medium', timeZone: ZONE });
const DAY_MS = 86_400_000;

const glyphs: Record<AuditCategory | 'agent', ComponentProps<typeof Icon>['name']> = {
  acesso: { ios: 'key', android: 'key' }, conteudo: { ios: 'doc.text', android: 'description' }, compartilhamento: { ios: 'square.and.arrow.up', android: 'share' },
  exclusao: { ios: 'trash', android: 'delete' }, lume: { ios: 'sparkles', android: 'auto_awesome' }, integracoes: { ios: 'powerplug', android: 'power' },
  configuracoes: { ios: 'gearshape', android: 'settings' }, agent: { ios: 'sparkles', android: 'auto_awesome' },
};
const periods: Option[] = [{ value: '7', label: 'Últimos 7 dias' }, { value: '30', label: 'Últimos 30 dias' }, { value: '90', label: 'Últimos 90 dias' }];
const outcomeWord = (outcome: string) => auditOutcomeLabels[outcome as AuditOutcome] ?? outcome;
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

/** "Hoje", "Ontem" or the date: the label of each day's group. */
function dayLabel(key: string, now: Date) {
  if (key === dayKey.format(now)) return 'Hoje';
  if (key === dayKey.format(new Date(now.getTime() - DAY_MS))) return 'Ontem';
  const [year, month, date] = key.split('-').map(Number);
  return dayFormat.format(new Date(Date.UTC(year, month - 1, date, 12)));
}

function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  const colors = useColors();
  return (
    <View accessible accessibilityLabel={[label, value, note].filter(Boolean).join(', ')}
      style={{ flexBasis: '47%', flexGrow: 1, gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.lg, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 14 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: colors.foreground, fontSize: 21, fontVariant: ['tabular-nums'] }}>{value}</Text>
      {note ? <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{note}</Text> : null}
    </View>
  );
}

function Chip({ label, pressed, onPress }: { label: string; pressed: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: pressed }} onPress={onPress} hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed: down }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, borderWidth: 1,
        borderColor: pressed ? colors.foreground : colors.border, backgroundColor: pressed ? colors.foreground : down ? colors.accent : 'transparent' })}>
      <Text style={{ color: pressed ? colors.background : colors.foreground, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

function EntryRow({ entry, onPress }: { entry: ActivityEntry; onPress: () => void }) {
  const colors = useColors();
  const title = `${entry.actor} ${entry.line}`;
  const outcome = entry.outcome !== 'ok' ? outcomeWord(entry.outcome) : '';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. Ver detalhes`} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <View style={{ width: 20, alignItems: 'center' }}><Icon name={glyphs[entry.actorKind === 'agent' ? 'agent' : entry.category]} color={colors.mutedForeground} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
          {auditCategoryLabels[entry.category]}{outcome ? <> · <Text style={{ color: entry.outcome === 'error' ? colors.destructive : colors.mutedForeground }}>{outcome}</Text></> : null}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {entry.sensitive ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
        <Text style={{ color: colors.foreground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{timeFormat.format(new Date(entry.occurredAt))}</Text>
      </View>
    </Pressable>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text style={{ width: 110, color: colors.mutedForeground, fontSize: 14 }}>{label}</Text>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Text selectable style={{ color: colors.foreground, fontSize: 14 }}>{children}</Text> : children}</View>
    </View>
  );
}

/** Who, what, when, where from: everything the trail kept about one event, the address masked. A sheet from the bottom, as the web's on a phone. */
function EventDetail({ entry, onClose }: { entry: ActivityEntry; onClose: () => void }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const resource = entry.resource;
  const caseId = resource?.caseId ?? null;
  const go = (pathname: '/casos/[id]' | '/arquivo/[id]', id: string) => { onClose(); router.push({ pathname, params: { id } }); };
  const link = (label: string, onPress: () => void) => (
    <Text accessibilityRole="link" onPress={onPress} style={{ color: colors.brandInk, fontSize: 14, textDecorationLine: 'underline' }}>{label}</Text>
  );
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel="Fechar" importantForAccessibility="no" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <View style={{ maxHeight: '85%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: bottom }}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 16 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '500' }}>{entry.actor} {entry.line}</Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 13, paddingTop: 4, paddingBottom: 8 }}>{auditCategoryLabels[entry.category]}{entry.sensitive ? ' · evento sensível' : ''}</Text>
          <DetailRow label="Quando">{fullFormat.format(new Date(entry.occurredAt))}</DetailRow>
          <DetailRow label="Quem">{entry.actor.replace(/,$/, '')}</DetailRow>
          <DetailRow label="Resultado">{outcomeWord(entry.outcome)}</DetailRow>
          {resource ? <DetailRow label="Recurso">{caseId ? link(resource.label ?? 'Abrir', () => go('/casos/[id]', caseId)) : resource.label ?? 'Removido'}</DetailRow> : null}
          {entry.sources.length ? <DetailRow label="Fontes"><View style={{ gap: 6 }}>{entry.sources.map(source => <View key={source.id}>{link(source.name, () => go('/arquivo/[id]', source.id))}</View>)}</View></DetailRow> : null}
          {entry.ip ? <DetailRow label="Endereço IP">{entry.ip}</DetailRow> : null}
          {entry.region ? <DetailRow label="Região">{entry.region}</DetailRow> : null}
          {entry.device ? <DetailRow label="Dispositivo">{entry.device}</DetailRow> : null}
          {entry.sessionId ? <DetailRow label="Sessão">{`…${entry.sessionId.slice(-8)}`}</DetailRow> : null}
          {entry.source !== 'audit' ? <DetailRow label="Origem">Registro anterior à trilha, sem endereço e dispositivo</DetailRow> : null}
          <Text style={{ color: colors.mutedForeground, fontSize: 12, paddingTop: 12 }}>O endereço IP aparece mascarado. O completo está na exportação em CSV e na exportação dos dados do escritório.</Text>
          <View style={{ paddingTop: 16 }}><QuietButton label="Fechar" onPress={onClose} /></View>
        </ScrollView>
      </View>
    </Modal>
  );
}

type List = { entries: ActivityEntry[]; next: string | null; summary: ActivityPage['summary'] | null; people: NonNullable<ActivityPage['people']> };

/**
 * Atividade, as the web's: the 7-day figures, the category chips, the person and the period, the events grouped by day
 * in Brasília's time, each one opening its detail, "Mais antigos" for the next page and "Exportar CSV" with the filters.
 * `tabs` are the Escritório views, drawn under the title as on the web.
 */
export function ActivityView({ tabs }: { tabs: ReactNode }) {
  const colors = useColors();
  const [filters, setFilters] = useState<ActivityFilters>({ category: '', actor: ANYONE, days: '30' });
  const [list, setList] = useState<List | null>(null);
  const [failure, setFailure] = useState('');
  const [moreFailure, setMoreFailure] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportFailure, setExportFailure] = useState('');
  const [open, setOpen] = useState<ActivityEntry | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const mine = ++request.current;
    try {
      const page = await activityPage(filters, null);
      // The summary and the people come with every first page; the previous ones stay while a filter loads.
      if (mine === request.current) {
        setList(current => ({ entries: page.entries, next: page.next, summary: page.summary ?? current?.summary ?? null, people: page.people ?? current?.people ?? [] }));
        setFailure('');
      }
    } catch (cause) {
      if (mine === request.current) setFailure(failureOf(cause, 'Não foi possível carregar a atividade.'));
    }
  }, [filters]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function more() {
    if (!list?.next || loadingMore) return;
    const mine = request.current;
    setLoadingMore(true); setMoreFailure('');
    try {
      const page = await activityPage(filters, list.next);
      if (mine === request.current) setList(current => current && { ...current, entries: [...current.entries, ...page.entries], next: page.next });
    } catch {
      if (mine === request.current) setMoreFailure('Não foi possível carregar mais. Tente de novo.');
    } finally {
      setLoadingMore(false);
    }
  }

  async function exportCsv() {
    setExporting(true); setExportFailure('');
    try {
      await openWithAnotherApp(await exportActivity(filters), 'text/csv');
    } catch (cause) {
      setExportFailure(failureOf(cause, 'Não foi possível exportar a atividade.'));
    } finally {
      setExporting(false);
    }
  }

  const set = (patch: Partial<ActivityFilters>) => setFilters(current => ({ ...current, ...patch }));
  const filtered = Boolean(filters.category || filters.actor !== ANYONE);
  const now = new Date();
  const sections = useMemo(() => {
    const byDay = new Map<string, ActivityEntry[]>();
    for (const entry of list?.entries ?? []) {
      const key = dayKey.format(new Date(entry.occurredAt));
      byDay.set(key, [...(byDay.get(key) ?? []), entry]);
    }
    return [...byDay].map(([key, data]) => ({ key, data }));
  }, [list]);
  const summary = list?.summary ?? null;
  const people: Option[] = [
    { value: ANYONE, label: 'Todas as pessoas' },
    ...(list?.people ?? []).map(person => ({ value: person.id, label: `${person.name}${person.kind === 'owner' ? ' (você)' : person.kind === 'client' ? ' (cliente)' : ''}` })),
    { value: 'agent', label: 'Lume' }, { value: 'system', label: 'Plataforma e rotinas' },
  ];

  const header = (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Acessos, documentos, compartilhamentos e ações do Lume no seu escritório</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>Atividade</Text>
      </View>
      <QuietButton label={exporting ? 'Exportando…' : 'Exportar CSV'} disabled={exporting} onPress={() => void exportCsv()} />
      {exportFailure ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{exportFailure}</Text> : null}
      {tabs}
      <View accessibilityLabel="Últimos 7 dias" style={{ gap: 8 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '500' }}>Últimos 7 dias</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          <Kpi label="Entradas" value={summary ? String(summary.signIns) : '—'} note={summary && summary.failures > 0 ? `${summary.failures} com senha errada` : undefined} />
          <Kpi label="Dispositivos" value={summary ? String(summary.devices) : '—'} />
          <Kpi label="Downloads e exportações" value={summary ? String(summary.downloads) : '—'} />
          <Kpi label="Ações do Lume" value={summary ? String(summary.agentActions) : '—'} />
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Categoria" contentContainerStyle={{ gap: 8 }}>
        <Chip label="Tudo" pressed={!filters.category} onPress={() => set({ category: '' })} />
        {auditCategories.map(category => <Chip key={category} label={auditCategoryLabels[category]} pressed={filters.category === category} onPress={() => set({ category })} />)}
      </ScrollView>
      {/* The web's two selects side by side on a phone, each naming its choice. */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><SelectBox label="Pessoa" value={filters.actor} options={people} onChange={actor => set({ actor })} /></View>
        <View style={{ flex: 1 }}><SelectBox label="Período" value={filters.days} options={periods} onChange={days => set({ days: days as ActivityFilters['days'] })} /></View>
      </View>
      {failure && list ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{failure}</Text> : null}
    </View>
  );

  const footer = list?.next || moreFailure ? (
    <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
      {list?.next ? <QuietButton bare label={loadingMore ? 'Carregando…' : 'Mais antigos'} disabled={loadingMore} onPress={() => void more()} /> : null}
      {moreFailure ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.mutedForeground, fontSize: 13 }}>{moreFailure}</Text> : null}
    </View>
  ) : undefined;

  return (
    <>
      <SectionList
        style={{ flex: 1, backgroundColor: colors.background }}
        sections={list ? sections : []}
        keyExtractor={entry => `${entry.source}:${entry.id}`}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        ListEmptyComponent={!list ? (failure ? (
          <View style={{ padding: 16, gap: 16 }}>
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{failure}</Text>
            <PrimaryButton label="Tentar de novo" busyLabel="Carregando…" onPress={() => void load()} />
          </View>
        ) : <ActivityIndicator accessibilityLabel="Carregando a atividade…" color={colors.brand} style={{ paddingVertical: 32 }} />)
          : <Text style={{ color: colors.mutedForeground, fontSize: 15, padding: 16 }}>{filtered ? 'Nada registrado com estes filtros no período.' : 'Nada registrado no período.'}</Text>}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '500', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>{dayLabel(section.key, now)}</Text>
        )}
        renderItem={({ item }) => <EntryRow entry={item} onPress={() => setOpen(item)} />}
      />
      {open ? <EventDetail entry={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
