import { router, usePathname } from 'expo-router';
import { useDrawerStatus, type DrawerContentComponentProps } from 'expo-router/drawer';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConversationRowActions, useConversationActions } from '@/components/chat/conversation-actions';
import { Glass, LIQUID_GLASS } from '@/components/glass';
import { Icon } from '@/components/icon';
import { authClient } from '@/lib/auth';
import { applyConversationChange, useConversationChanges } from '@/lib/conversation-changes';
import { listConversations, type Conversation } from '@/lib/conversations';
import { useResearchRelease } from '@/lib/research';
import { useColors } from '@/lib/theme';
import { BetaLabel, ExperimentalGroup, RecentsSection } from './menu-groups';
import { newRequest } from './phone-bar';

/** How many conversations "Recentes" lists before "Ver todas", as on the web. */
const RECENT_CONVERSATIONS = 8;

/** On glass the menu is a panel that floats off the screen's edges, as the system's sidebars do. */
const FLOAT_GAP = 8;
const PANEL_RADIUS = 28;

type IconName = { ios: string; android: string };

/** The office's places, as the web sidebar's `sidebarLinks` (Cofre, Agenda, Mensagens, Escritório). */
type Href = '/casos' | '/pesquisas' | '/processos' | '/agenda' | '/escritorio' | '/honorarios' | '/mensagens';
type Place = { href: Href; label: string; icon: IconName };
const PLACES: Place[] = [
  { href: '/casos', label: 'Cofre', icon: { ios: 'folder', android: 'folder' } },
  { href: '/agenda', label: 'Agenda', icon: { ios: 'calendar', android: 'calendar_today' } },
  { href: '/mensagens', label: 'Mensagens', icon: { ios: 'bubble.left.and.bubble.right', android: 'forum' } },
  { href: '/escritorio', label: 'Escritório', icon: { ios: 'briefcase', android: 'work' } },
];

/**
 * The modules in test, in the web navigation's order, under "Experimental". Pesquisa shows only where the server has
 * released it, as on the web.
 */
const RESEARCH: Place = { href: '/pesquisas', label: 'Pesquisa', icon: { ios: 'scalemass', android: 'balance' } };
const EXPERIMENTAL: Place[] = [
  RESEARCH,
  { href: '/processos', label: 'Processos', icon: { ios: 'envelope.open', android: 'drafts' } },
  { href: '/honorarios', label: 'Honorários', icon: { ios: 'wallet.pass', android: 'account_balance_wallet' } },
];

function Row({ label, icon, active, onPress, children }: { label: string; icon?: IconName; active?: boolean; onPress: () => void; children?: ReactNode }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: LIQUID_GLASS ? 14 : 8,
        backgroundColor: active || pressed ? colors.accent : 'transparent' })}>
      {icon ? <Icon name={icon as never} color={colors.mutedForeground} /> : null}
      <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>{label}</Text>
      {children}
    </Pressable>
  );
}

/**
 * The side menu, as the web's phone sheet: the Lume, which leads to the start; "Novo pedido"; the office's
 * places and the modules under "Experimental"; the recent conversations, which fold; and the person at the foot, who opens Perfil.
 */
export function OfficeMenu({ navigation }: DrawerContentComponentProps) {
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const pathname = usePathname();
  const open = useDrawerStatus() === 'open';
  const { data: session } = authClient.useSession();
  const researchReleased = useResearchRelease();
  const experimental = researchReleased ? EXPERIMENTAL : EXPERIMENTAL.filter(place => place !== RESEARCH);
  const [recent, setRecent] = useState<Conversation[] | null>(null);

  // Read each time the menu opens, so a conversation started a moment ago is already there.
  useEffect(() => {
    if (!open) return;
    let live = true;
    listConversations()
      .then(conversations => { if (live) setRecent([...conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, RECENT_CONVERSATIONS)); })
      .catch(() => { if (live) setRecent(current => current ?? []); });
    return () => { live = false; };
  }, [open]);

  // The web's pencil and bin on each recent conversation; the list follows a change made here or in the history.
  const actions = useConversationActions();
  useConversationChanges(change => setRecent(current => current && applyConversationChange(current, change)));

  const go = (action: () => void) => { navigation.closeDrawer(); action(); };

  return (
    <View style={LIQUID_GLASS ? { flex: 1, paddingTop: top, paddingBottom: Math.max(bottom, FLOAT_GAP), paddingLeft: FLOAT_GAP } : { flex: 1 }}>
    <Glass style={LIQUID_GLASS ? { flex: 1, borderRadius: PANEL_RADIUS, overflow: 'hidden', paddingVertical: 8 } : { flex: 1, paddingTop: top, paddingBottom: bottom }} flat={{ backgroundColor: colors.canvas }}>
      <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Lume, Início" onPress={() => go(() => router.navigate('/'))}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 22, backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Lume</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 8, gap: 16 }}>
        <View style={{ gap: 1 }}>
          <Row label="Novo pedido" icon={{ ios: 'square.and.pencil', android: 'edit_square' }} onPress={() => go(newRequest)} />
          {PLACES.map(place => (
            <Row key={place.href} label={place.label} icon={place.icon} active={pathname.startsWith(place.href)} onPress={() => go(() => router.navigate(place.href))} />
          ))}
          <ExperimentalGroup active={experimental.some(place => pathname.startsWith(place.href))}>
            {experimental.map(place => (
              <Row key={place.href} label={place.label} icon={place.icon} active={pathname.startsWith(place.href)} onPress={() => go(() => router.navigate(place.href))}>
                <BetaLabel />
              </Row>
            ))}
          </ExperimentalGroup>
        </View>
        <RecentsSection>
          {recent === null ? null : recent.length === 0
            ? <Text style={{ color: colors.mutedForeground, fontSize: 14, paddingHorizontal: 10 }}>Nenhuma conversa ainda.</Text>
            : recent.map(conversation => (
              <View key={conversation.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Row label={conversation.title || 'Nova conversa'}
                    onPress={() => go(() => router.navigate({ pathname: '/', params: { conversa: conversation.id, titulo: conversation.title || 'Nova conversa' } }))} />
                </View>
                <ConversationRowActions conversation={conversation} onRename={actions.rename} onRemove={actions.remove} />
              </View>
            ))}
          <Row label="Ver todas" onPress={() => go(() => router.push('/conversas'))} />
        </RecentsSection>
      </ScrollView>
      <View style={{ paddingHorizontal: 8, paddingTop: 8, borderTopWidth: LIQUID_GLASS ? 0 : 1, borderTopColor: colors.border }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Perfil de ${session?.user.name ?? 'você'}`} onPress={() => go(() => router.navigate('/perfil'))}
          style={({ pressed }) => ({ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Icon name={{ ios: 'person.crop.circle', android: 'account_circle' }} color={colors.mutedForeground} size={22} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{session?.user.name}</Text>
            <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{session?.user.email}</Text>
          </View>
        </Pressable>
      </View>
      {actions.dialog}
    </Glass>
    </View>
  );
}
