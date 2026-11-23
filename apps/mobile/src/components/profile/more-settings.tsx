import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { ProfileSectionHead } from '@/components/profile/section-head';
import { useColors } from '@/lib/theme';

type Row = { title: string; detail: string; href: Href };

/** The web's "Mais ajustes", in its order and words; each row opens its own screen. */
const ROWS: readonly Row[] = [
  { title: 'Sobre você', detail: 'Edite foto, nome, atuação, OAB, cidade e o resumo que os outros veem.', href: '/perfil-sobre' },
  { title: 'Acesso', detail: 'Troque o e-mail e a senha que você usa para entrar.', href: '/perfil-acesso' },
  { title: 'Uso', detail: 'Veja quanto do seu limite de uso da IA do Lume já foi usado.', href: '/perfil-uso' },
  { title: 'Personalizar Lume', detail: 'Defina regras, conhecimentos e o modelo de Word do agente.', href: '/personalizar-lume' },
  { title: 'Memória do Lume', detail: 'Veja o que o Lume guardou na memória sobre você.', href: '/memoria' },
];

function MoreRow({ title, detail, href }: Row) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(href)}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 8,
        borderRadius: tokens.radii.md, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>{detail}</Text>
      </View>
      <Icon name={{ ios: 'chevron.right', android: 'chevron_right' }} color={colors.mutedForeground} size={14} />
    </Pressable>
  );
}

export function MoreSettings() {
  return (
    <View style={{ gap: 18 }}>
      <ProfileSectionHead title="Mais ajustes" />
      <View style={{ gap: 2 }}>
        {ROWS.map(row => <MoreRow key={row.title} {...row} />)}
      </View>
    </View>
  );
}
