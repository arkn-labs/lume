import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
const CARET = { ios: 'chevron.down', android: 'expand_more' } as const;
const RECENTS_KEY = 'lume-menu-recents';

/** The web's caret: down while the group is open, turned to the right while it is folded. */
function Caret({ open, size }: { open: boolean; size: number }) {
  const colors = useColors();
  return (
    <View style={{ transform: [{ rotate: open ? '0deg' : '-90deg' }] }}>
      <Icon name={CARET} color={colors.mutedForeground} size={size} />
    </View>
  );
}

/** The web's BETA tag beside a module in test. */
export function BetaLabel() {
  const colors = useColors();
  return (
    <Text style={{ color: colors.foreground, fontFamily: MONO, fontSize: 10, lineHeight: 12, letterSpacing: 0.5,
      borderWidth: 1, borderColor: colors.foreground, borderRadius: 3, paddingHorizontal: 4, paddingVertical: 2 }}>BETA</Text>
  );
}

/**
 * "Experimental", as in the web's phone sheet: a row with the flask and a caret that unfolds the modules in test
 * under it. It starts open only when the place on screen is one of them, as on the web.
 */
export function ExperimentalGroup({ active, children }: { active: boolean; children: ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState(active);
  useEffect(() => { if (active) setOpen(true); }, [active]);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8,
          backgroundColor: (active && !open) || pressed ? colors.accent : 'transparent' })}>
        <Icon name={{ ios: 'flask', android: 'science' }} color={colors.mutedForeground} />
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>Experimental</Text>
        <Caret open={open} size={14} />
      </Pressable>
      {open ? (
        <View style={{ paddingLeft: 16, gap: 1 }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 12, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 6 }}>Em teste. Podem mudar ou sair.</Text>
          {children}
        </View>
      ) : null}
    </>
  );
}

/**
 * "Recentes", as on the web: its title folds and unfolds the list, open at first. The phone keeps the choice between
 * launches, as the web keeps it in the browser.
 */
export function RecentsSection({ children }: { children: ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let live = true;
    SecureStore.getItemAsync(RECENTS_KEY).then(stored => { if (live && stored === '0') setOpen(false); }, () => undefined);
    return () => { live = false; };
  }, []);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    void SecureStore.setItemAsync(RECENTS_KEY, next ? '1' : '0').catch(() => undefined);
  };
  return (
    <View style={{ gap: 1 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle} hitSlop={{ top: 6, bottom: 6 }}
        style={{ minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 10 }}>
        <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, fontWeight: '500' }}>Recentes</Text>
        <Caret open={open} size={12} />
      </Pressable>
      {open ? children : null}
    </View>
  );
}
