import { router, usePathname } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, View, type ScrollViewProps } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, LIQUID_GLASS } from '@/components/glass';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';
import { newRequest } from './phone-bar';

type Tab = { href: '/' | '/casos' | '/agenda' | '/mensagens'; label: string; icon: string; selectedIcon: string };

/** The places a person goes to all day; the rest of the office stays in the menu. */
const TABS: Tab[] = [
  { href: '/', label: 'Lume', icon: 'bubble.left', selectedIcon: 'bubble.left.fill' },
  { href: '/casos', label: 'Cofre', icon: 'folder', selectedIcon: 'folder.fill' },
  { href: '/agenda', label: 'Agenda', icon: 'calendar', selectedIcon: 'calendar' },
  { href: '/mensagens', label: 'Mensagens', icon: 'bubble.left.and.bubble.right', selectedIcon: 'bubble.left.and.bubble.right.fill' },
];

const BAR_HEIGHT = 62;
const BAR_INSET = 4;
const EDGE_GAP = 20;
/** The bar sits a little into the home indicator's area, as the system's own tab bar does. */
const MIN_BOTTOM_GAP = 12;
const HOME_INDICATOR_OVERLAP = 10;

const barBottomFor = (bottom: number) => Math.max(bottom - HOME_INDICATOR_OVERLAP, MIN_BOTTOM_GAP);
/** From the screen's foot to a little above the bar: what a screen's last line has to clear. */
const clearanceFor = (bottom: number) => barBottomFor(bottom) + BAR_HEIGHT + 8;

/**
 * For the lists of the office screens: they run under the bar down to the screen's foot, and this lets their end
 * scroll up clear of it. The app stays upright, so the inset the window started with is the one it keeps.
 */
const SCROLL_CLEARANCE = clearanceFor(initialWindowMetrics?.insets.bottom ?? 0);
export const TAB_BAR_SCROLL: Pick<ScrollViewProps, 'contentInset' | 'scrollIndicatorInsets'> = LIQUID_GLASS
  ? { contentInset: { bottom: SCROLL_CLEARANCE }, scrollIndicatorInsets: { bottom: SCROLL_CLEARANCE } }
  : {};

const isSelected = (tab: Tab, pathname: string) => (tab.href === '/' ? pathname === '/' : pathname.startsWith(tab.href));

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardWillShow', () => setOpen(true));
    const hidden = Keyboard.addListener('keyboardWillHide', () => setOpen(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  return open;
}

/**
 * An office screen on an iPhone with glass: the screen, and floating over its foot a capsule with the main places
 * and, apart, the round "Novo pedido". `clear` keeps the screen's own foot above the bar, for a screen that ends in
 * a field; the others run under it, down to the screen's foot. The bar leaves while the keyboard is up.
 */
export function GlassTabsScene({ clear, children }: { clear: boolean; children: ReactNode }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const pathname = usePathname();
  const keyboardOpen = useKeyboardOpen();
  const barBottom = barBottomFor(bottom);
  // A screen that is not kept clear reaches the screen's foot, under the bar; its lists carry TAB_BAR_SCROLL.
  const cleared = !clear ? 0 : keyboardOpen ? bottom : clearanceFor(bottom);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingBottom: cleared }}>{children}</View>
      {keyboardOpen ? null : (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: EDGE_GAP, right: EDGE_GAP, bottom: barBottom, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Glass interactive accessibilityRole="tablist" style={{ flex: 1, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, padding: BAR_INSET, flexDirection: 'row' }}>
            {TABS.map(tab => {
              const selected = isSelected(tab, pathname);
              const ink = selected ? colors.foreground : colors.mutedForeground;
              return (
                <Pressable key={tab.href} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }} onPress={() => router.navigate(tab.href)}
                  style={{ flex: 1, borderRadius: (BAR_HEIGHT - BAR_INSET * 2) / 2, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: selected ? colors.accent : 'transparent' }}>
                  <Icon name={{ ios: (selected ? tab.selectedIcon : tab.icon) as never, android: '' }} color={ink} size={22} />
                  <Text numberOfLines={1} style={{ color: ink, fontSize: 10, fontWeight: selected ? '600' : '500' }}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </Glass>
          <Pressable accessibilityRole="button" accessibilityLabel="Novo pedido" onPress={newRequest}>
            <Glass interactive style={{ width: BAR_HEIGHT, height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={{ ios: 'square.and.pencil', android: 'edit_square' }} color={colors.foreground} size={24} />
            </Glass>
          </Pressable>
        </View>
      )}
    </View>
  );
}
