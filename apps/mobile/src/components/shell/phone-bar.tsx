import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, LIQUID_GLASS } from '@/components/glass';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';
import { useUnreadNotifications } from '@/lib/unread';

/** "Novo pedido" from anywhere: the Lume screen with a fresh composer, as the web's button does. */
export function newRequest() {
  router.navigate({ pathname: '/', params: { novo: String(Date.now()) } });
}

function BarButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed && !LIQUID_GLASS ? colors.accent : 'transparent' })}>
      {children}
    </Pressable>
  );
}

const BAR_HEIGHT = 56;
/** On glass the bar has no rule under it: its buttons float over the page, as the system's toolbars do. */
const BAR_BORDER = LIQUID_GLASS ? 0 : 1;

/** A group of bar buttons: one capsule of glass on an iPhone that has it, and nothing around them elsewhere. */
function BarGroup({ children }: { children: ReactNode }) {
  return <Glass interactive style={{ flexDirection: 'row', borderRadius: 22 }}>{children}</Glass>;
}

/**
 * How far the bar pushes a screen down. A KeyboardAvoidingView under the bar takes it as
 * keyboardVerticalOffset: it measures itself from the screen's top, not the window's, and would
 * otherwise leave the bar's height of the composer behind the keyboard.
 */
export function usePhoneBarHeight() {
  return useSafeAreaInsets().top + BAR_HEIGHT + BAR_BORDER;
}

/**
 * The phone's top bar, as on the web's phone layout: the menu, which opens the side menu; the title of
 * the screen; then "Novo pedido" and the bell, with a dot while something is unread. Without a title the bar is
 * its buttons alone, for a screen that opens with its own.
 */
export function PhoneBar({ title, onMenu }: { title: string; onMenu: () => void }) {
  const colors = useColors();
  const { top } = useSafeAreaInsets();
  const unread = useUnreadNotifications();
  const bellLabel = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? 'lida' : 'lidas'}` : 'Notificações';
  return (
    <View style={{ paddingTop: top, backgroundColor: colors.background, borderBottomWidth: BAR_BORDER, borderBottomColor: colors.border }}>
      <View style={{ height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', paddingHorizontal: LIQUID_GLASS ? 16 : 6 }}>
        <View style={{ width: 88, flexDirection: 'row' }}>
          <BarGroup>
            <BarButton label="Abrir o menu" onPress={onMenu}>
              <Icon name={{ ios: 'line.3.horizontal', android: 'menu' }} color={colors.mutedForeground} />
            </BarButton>
          </BarGroup>
        </View>
        {title
          ? <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: colors.foreground, fontSize: LIQUID_GLASS ? 17 : 15, fontWeight: LIQUID_GLASS ? '600' : '500' }}>{title}</Text>
          : <View style={{ flex: 1 }} />}
        <View style={{ width: 88, flexDirection: 'row', justifyContent: 'flex-end' }}>
          <BarGroup>
            {/* On glass "Novo pedido" is the round button beside the tab bar. */}
            {LIQUID_GLASS ? null : (
              <BarButton label="Novo pedido" onPress={newRequest}>
                <Icon name={{ ios: 'square.and.pencil', android: 'edit_square' }} color={colors.mutedForeground} />
              </BarButton>
            )}
            <BarButton label={bellLabel} onPress={() => router.navigate('/notificacoes')}>
              <Icon name={{ ios: 'bell', android: 'notifications' }} color={colors.mutedForeground} />
              {unread > 0 ? <View style={{ position: 'absolute', top: 10, right: 10, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
            </BarButton>
          </BarGroup>
        </View>
      </View>
    </View>
  );
}
