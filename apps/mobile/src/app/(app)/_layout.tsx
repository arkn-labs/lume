import { Drawer } from 'expo-router/drawer';
import { useColorScheme, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIQUID_GLASS } from '@/components/glass';
import { AccessGate } from '@/components/access-gate';
import { OfficeMenu } from '@/components/shell/office-menu';
import { GlassTabsScene } from '@/components/shell/glass-tabs';
import { PhoneBar } from '@/components/shell/phone-bar';
import { useWorkspaceAccess } from '@/lib/workspace-access';
import { useColors } from '@/lib/theme';

/** The menu sheet's width on the web's phone layout: up to 320px, never more than 86% of the screen. */
const MENU_MAX_WIDTH = 320;
const MENU_SCREEN_SHARE = 0.86;
/**
 * The screens that open with their own title. On glass the bar leaves its title out over them, as the system's
 * bar does over a large title; elsewhere both stay, as on the web's phone layout.
 */
const OWN_TITLE = new Set(['casos', 'pesquisas', 'processos', 'agenda', 'escritorio', 'honorarios', 'mensagens', 'mensagens-whatsapp', 'perfil']);

/**
 * The office's screens, laid out as the web on a phone: a top bar with the menu, the screen's title,
 * "Novo pedido" and the bell; the menu slides in from the left with the places and the recent conversations.
 */
export default function OfficeLayout() {
  const colors = useColors();
  const dark = useColorScheme() === 'dark';
  const { width } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const { access, check } = useWorkspaceAccess();
  if (access.state !== 'open') return <AccessGate access={access} onRetry={check} />;
  return (
    <Drawer
      drawerContent={props => <OfficeMenu {...props} />}
      // On glass each screen carries the floating tab bar; only the Lume ends in a field that must stay above it.
      screenLayout={LIQUID_GLASS ? ({ route, children }) => <GlassTabsScene clear={route.name === 'index'}>{children}</GlassTabsScene> : undefined}
      screenOptions={{
        // An iPhone's menu pushes the screen aside by default and bares the window behind it; the glass panel floats over the screen instead.
        // The shade behind it is the system's for a sheet: light over a light screen, where the default reads as grey.
        ...(LIQUID_GLASS ? { drawerType: 'front' as const, overlayColor: dark ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.2)' } : null),
        header: ({ navigation, options, route }) => (
          <PhoneBar title={typeof options.title !== 'string' || (LIQUID_GLASS && OWN_TITLE.has(route.name)) ? '' : options.title} onMenu={() => navigation.openDrawer()} />
        ),
        drawerStyle: { width: Math.min(MENU_MAX_WIDTH, width * MENU_SCREEN_SHARE), backgroundColor: LIQUID_GLASS ? 'transparent' : colors.canvas },
        // The shaded side of the open menu, read aloud by a screen reader; the library says "Close drawer".
        overlayAccessibilityLabel: 'Fechar o menu',
        // The tabs used to keep the screens above the phone's navigation bar; without them the scene does.
        sceneStyle: { backgroundColor: colors.background, paddingBottom: LIQUID_GLASS ? 0 : bottom },
      }}
    >
      <Drawer.Screen name="index" options={{ title: 'Lume' }} />
      <Drawer.Screen name="casos" options={{ title: 'Cofre' }} />
      <Drawer.Screen name="pesquisas" options={{ title: 'Pesquisa' }} />
      <Drawer.Screen name="processos" options={{ title: 'Processos' }} />
      <Drawer.Screen name="agenda" options={{ title: 'Calendário' }} />
      <Drawer.Screen name="escritorio" options={{ title: 'Escritório' }} />
      <Drawer.Screen name="honorarios" options={{ title: 'Honorários' }} />
      <Drawer.Screen name="mensagens" options={{ title: 'Mensagens' }} />
      {/* Reached from Mensagens' channel tabs; their paths keep Mensagens lit in the menu. */}
      <Drawer.Screen name="mensagens-email" options={{ title: 'E-mails' }} />
      <Drawer.Screen name="mensagens-whatsapp" options={{ title: 'WhatsApp' }} />
      <Drawer.Screen name="notificacoes" options={{ title: 'Notificações' }} />
      <Drawer.Screen name="perfil" options={{ title: 'Perfil' }} />
    </Drawer>
  );
}
