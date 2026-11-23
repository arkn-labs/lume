import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { AlertText } from '@/components/alert-text';
import { Icon } from '@/components/icon';
import { authClient } from '@/lib/auth';
import { listConversations } from '@/lib/conversations';
import { listCases } from '@/lib/cases';
import { dayOf } from '@/lib/day-overview';
import { firstName, greeting, loadNeeds, loadRecents, needsYou, relativeWhen, type DriveItem, type NeedCard, type NeedTarget } from '@/lib/inicio';
import { useColors } from '@/lib/theme';

type Loaded<T> = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; value: T };

function open(target: NeedTarget) {
  if (target.kind === 'task') router.push({ pathname: '/tarefa/[id]', params: { id: target.id } });
  else if (target.kind === 'case') router.push({ pathname: '/casos/[id]', params: { id: target.caseId } });
  else if (target.kind === 'publications') router.navigate('/processos');
  // A confirmation opens its conversation here, where the card waits; one without a conversation is in the history.
  else if (target.conversationId) router.setParams({ conversa: target.conversationId, titulo: undefined });
  else router.push('/conversas');
}

function openItem(item: DriveItem) {
  if (item.kind === 'document') router.push({ pathname: '/documento/[id]', params: { id: item.id } });
  else router.push({ pathname: '/arquivo/[id]', params: { id: item.id, name: item.title, mimeType: item.mimeType } });
}

function Quiet({ children, alert }: { children: string; alert?: boolean }) {
  const colors = useColors();
  return alert
    ? <AlertText style={{ color: colors.mutedForeground, fontSize: 14 }}>{children}</AlertText>
    : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{children}</Text>;
}

const HOURGLASS = { ios: 'hourglass', android: 'hourglass_empty' } as const;

/** A card of "Precisa de você", as the web's: the reason in brand ink (a late deadline in red, with the hourglass), the title, one muted line. */
function Card({ card }: { card: NeedCard }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[card.label, card.title, card.detail].filter(Boolean).join(', ')} onPress={() => open(card.target)}
      style={({ pressed }) => ({ gap: 4, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: tokens.radii.lg,
        backgroundColor: pressed ? colors.accent : colors.card, paddingHorizontal: 16, paddingVertical: 14 })}>
      {card.late ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={HOURGLASS} color={colors.destructive} size={16} />
          <Text style={{ color: colors.destructive, fontSize: 13, fontWeight: '500' }}>{card.label}</Text>
        </View>
      ) : <Text style={{ color: colors.brandInk, fontSize: 13, fontWeight: '500' }}>{card.label}</Text>}
      <Text numberOfLines={2} style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{card.title}</Text>
      {card.detail ? <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{card.detail}</Text> : null}
    </Pressable>
  );
}

function Section({ title, count, link, children }: { title: string; count?: number; link?: { label: string; onPress: () => void }; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" accessibilityLabel={count ? `${title}: ${count} ${count === 1 ? 'item' : 'itens'}` : title}
          style={{ flex: 1, color: colors.foreground, fontSize: 19 }}>
          {title}
          {count ? <Text style={{ color: colors.brand, fontSize: 15, fontVariant: ['tabular-nums'] }}>{`  ${count}`}</Text> : null}
        </Text>
        {link ? (
          <Pressable accessibilityRole="link" onPress={link.onPress} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{link.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function RecentRow({ item, now }: { item: DriveItem; now: Date }) {
  const colors = useColors();
  const when = relativeWhen(item.at, now);
  const detail = item.kind === 'document' ? `${when} · só você` : when;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}, ${item.kind === 'document' ? 'documento do Lume' : 'arquivo'}, ${detail}`} onPress={() => openItem(item)}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, borderRadius: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={item.kind === 'document' ? { ios: 'doc.text', android: 'description' } : { ios: 'doc', android: 'draft' }} color={colors.mutedForeground} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15 }}>{item.title}</Text>
        <Text numberOfLines={1} style={{ color: colors.subtleForeground, fontSize: 13 }}>{detail}</Text>
      </View>
    </Pressable>
  );
}

/**
 * The web's Início, on the new request: the greeting, what needs the person today and their newest files.
 * While the person writes, only the greeting stays, as on the web.
 */
export function Inicio({ composing }: { composing: boolean }) {
  const colors = useColors();
  const { data: session } = authClient.useSession();
  const [needs, setNeeds] = useState<Loaded<NeedCard[]>>({ state: 'loading' });
  const [recents, setRecents] = useState<Loaded<DriveItem[]>>({ state: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  const now = new Date();
  const dayKey = dayOf(now).today;
  const day = useMemo(() => dayOf(new Date(`${dayKey}T12:00:00`)), [dayKey]);

  const load = useCallback(async () => {
    const mine = ++request.current;
    const live = () => mine === request.current;
    await Promise.all([
      Promise.all([loadNeeds(day), listCases().catch(() => []), listConversations().catch(() => [])])
        .then(([sources, cases, conversations]) => {
          if (!live()) return;
          const caseNames = Object.fromEntries(cases.map(item => [item.id, item.name]));
          const titles = Object.fromEntries(conversations.map(item => [item.id, item.title]));
          setNeeds({ state: 'ready', value: needsYou({ ...sources, conversations: titles }, day, caseNames) });
        }, () => { if (live()) setNeeds(current => (current.state === 'ready' ? current : { state: 'failed' })); }),
      loadRecents().then(
        items => { if (live()) setRecents({ state: 'ready', value: items }); },
        () => { if (live()) setRecents(current => (current.state === 'ready' ? current : { state: 'failed' })); },
      ),
    ]);
  }, [day]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }

  const name = firstName(session?.user.name ?? '');
  const hello = `${greeting(now)}${name ? `, ${name}` : ''}`;
  const cards = needs.state === 'ready' ? needs.value : [];
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 32, padding: 20 }}
      refreshControl={composing ? undefined : <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.brand} colors={[colors.brand]} />}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 30, letterSpacing: -0.6, textAlign: 'center' }}>{hello}</Text>
      {composing ? null : (
        <>
          <Section title="Precisa de você" count={cards.length}>
            {needs.state === 'loading' ? <Quiet>Carregando o que precisa de você…</Quiet>
              : needs.state === 'failed' ? <Quiet alert>Não foi possível ver o que precisa de você agora.</Quiet>
              : cards.length ? <View style={{ gap: 10 }}>{cards.map(card => <Card key={card.key} card={card} />)}</View>
              : <Quiet>Nada pede você agora.</Quiet>}
          </Section>
          <Section title="Recentes no Cofre" link={{ label: 'Ver todos', onPress: () => router.navigate('/casos') }}>
            {recents.state === 'loading' ? <Quiet>Carregando os recentes…</Quiet>
              : recents.state === 'failed' ? <Quiet alert>Não foi possível carregar os recentes.</Quiet>
              : recents.value.length ? <View>{recents.value.map(item => <RecentRow key={item.key} item={item} now={now} />)}</View>
              : <Quiet>Nada no Cofre ainda. Os documentos do Lume e os seus arquivos aparecem aqui.</Quiet>}
          </Section>
        </>
      )}
    </ScrollView>
  );
}
