import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { localDate, type AgendaActivity } from '@k5/contracts/agenda';
import type { CrmClient } from '@k5/contracts/crm-client';
import type { VaultCase } from '@k5/contracts/vault-case';
import { AgendaRow, Row } from '@/components/agenda/agenda-rows';
import { clientSummary } from '@/components/clients/client-row';
import { Fact } from '@/components/fact';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { PortalSection } from '@/components/portal/portal-section';
import { PrimaryButton } from '@/components/primary-button';
import { ApiRequestError } from '@/lib/api';
import { listActivities } from '@/lib/agenda';
import { listCases } from '@/lib/cases';
import { getClient } from '@/lib/clients';
import { useColors } from '@/lib/theme';
import { useKeyboardScroll } from '@/lib/use-keyboard-scroll';

/** As the web's page: the first twenty of the client's tasks and meetings, and how many there are. */
const ACTIVITIES = 20;
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);

function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4, paddingTop: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingRight: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.mutedForeground, fontSize: 13, fontWeight: '600', paddingHorizontal: 16 }}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/** The street over the city, state and CEP, as the web's "Endereço". */
function address(client: CrmClient) {
  const place = [[client.city, client.state].filter(Boolean).join('/'), client.postalCode && `CEP ${client.postalCode}`].filter(Boolean).join(' · ');
  return [client.addressLine, place].filter(Boolean).join('\n') || 'Não informado';
}

/** A client as its own screen, as the web's page: contact, tasks and meetings, the cases in the Cofre, notes and Editar. */
export default function ClientScreen() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [client, setClient] = useState<CrmClient | null>(null);
  const [cases, setCases] = useState<VaultCase[]>([]);
  const [agenda, setAgenda] = useState<{ items: AgendaActivity[]; total: number } | null>(null);
  const [error, setError] = useState('');
  const [agendaFailure, setAgendaFailure] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const { inset, onScroll } = useKeyboardScroll(scroller);

  const load = useCallback(async () => {
    setError('');
    setAgendaFailure('');
    listCases().then(setCases).catch(() => undefined);
    listActivities({ clientId: id, limit: ACTIVITIES, offset: 0 }).then(page => setAgenda({ items: page.activities, total: page.total }))
      .catch(cause => setAgendaFailure(failureOf(cause, 'Não foi possível carregar as atividades.')));
    try {
      setClient(await getClient(id));
    } catch (cause) {
      setError(failureOf(cause, 'Não foi possível carregar o cliente.'));
    }
  }, [id]);
  // Read again when the screen comes back from Editar, so the saved fields show.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    setRevision(value => value + 1);
    await load();
    setRefreshing(false);
  }

  const edit = (
    <Pressable accessibilityRole="button" accessibilityLabel="Editar cliente" onPress={() => router.push({ pathname: '/cliente-form', params: { id } })} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.brandInk, fontSize: 16 }}>Editar</Text>
    </Pressable>
  );
  const title = <Stack.Screen options={{ title: client?.name ?? 'Cliente', headerRight: client ? () => edit : undefined }} />;
  if (!client && !error) return <>{title}<ActivityIndicator accessibilityLabel="Carregando cliente…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  if (!client) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{error}</Text>
        <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
      </View>
    );
  }

  const today = localDate(new Date());
  const names = { cases: cases.map(({ id: key, name }) => ({ id: key, name })), clients: [], members: [] };
  const caseName = (caseId: string) => cases.find(item => item.id === caseId)?.name ?? 'Abrir caso';
  const separator = <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />;
  const quiet = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingHorizontal: 16, paddingVertical: 6 }}>{text}</Text>;
  return (
    <ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={64} style={{ backgroundColor: colors.background }} contentContainerStyle={{ paddingBottom: 24 + bottom + inset }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {title}
      <View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 6 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{clientSummary(client)}</Text>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 22, fontWeight: '600' }}>{client.name}</Text>
        <QuietButton bare label="Ver honorários deste cliente" onPress={() => router.navigate({ pathname: '/honorarios', params: { clientId: id } })} />
      </View>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16, paddingTop: 12 }}>{error}</Text> : null}
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <Fact label="E-mail" value={client.email || 'Não informado'} onPress={client.email ? () => void Linking.openURL(`mailto:${client.email}`) : undefined} />
        <Fact label="Telefone" value={client.phone || 'Não informado'} onPress={client.phone ? () => void Linking.openURL(`tel:${client.phone!.replace(/[^+\d]/g, '')}`) : undefined} />
        <Fact label="Endereço" value={address(client)} />
      </View>
      <Section title={`Tarefas e reuniões${agenda ? ` ${agenda.total}` : ''}`}
        action={<QuietButton bare label="Ver na agenda" onPress={() => router.navigate({ pathname: '/agenda', params: { cliente: id, nome: client.name } })} />}>
        {agendaFailure ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14, paddingHorizontal: 16 }}>{agendaFailure}</Text>
          : !agenda ? <ActivityIndicator accessibilityLabel="Carregando atividades…" color={colors.brand} style={{ paddingVertical: 12 }} />
          : agenda.items.length ? agenda.items.map((activity, index) => (
            <View key={activity.id}>{index ? separator : null}<AgendaRow activity={activity} today={today} names={names} /></View>
          )) : quiet('Nenhuma atividade vinculada a este cliente.')}
        {agenda && agenda.total > agenda.items.length ? quiet(`Mostrando ${agenda.items.length} de ${agenda.total}.`) : null}
        <View style={{ paddingHorizontal: 12 }}>
          <QuietButton bare label="+ Nova atividade" accessibilityLabel={`Nova atividade de ${client.name}`}
            onPress={() => router.push({ pathname: '/agenda-form', params: { tipo: 'task', cliente: id, nome: client.name } })} />
        </View>
      </Section>
      <Section title="Casos no Cofre">
        {client.caseIds.length ? client.caseIds.map((caseId, index) => (
          <View key={caseId}>
            {index ? separator : null}
            <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={{ ios: 'folder', android: 'folder' }} color={colors.mutedForeground} /></View>}
              title={caseName(caseId)} meta="" label={caseName(caseId)}
              onPress={() => router.push({ pathname: '/casos/[id]', params: { id: caseId } })} />
          </View>
        )) : quiet('Nenhum caso vinculado.')}
      </Section>
      <Section title="Observações">
        <Text selectable style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 22, paddingHorizontal: 16 }}>{client.notes || 'Sem observações.'}</Text>
      </Section>
      <Section title="Portal do cliente" action={<QuietButton bare label="Atualizar portal" onPress={() => setRevision(value => value + 1)} />}>
        <PortalSection clientId={id} clientName={client.name} initialEmail={client.email ?? ''} revision={revision} />
      </Section>
    </ScrollView>
  );
}
