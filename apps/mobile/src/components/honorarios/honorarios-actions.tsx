import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { oabCatalog } from '@k5/contracts/honorarios-catalog';
import { MenuSheet } from '@/components/choice-field';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';

// The full 2026 tables, the same files the proposal editor cites page by page.
const oabTables = (['PE', 'RS'] as const).flatMap(uf => {
  const source = oabCatalog.find(item => item.uf === uf)?.source.split('#')[0];
  return source ? [{ uf, source }] : [];
});

/**
 * The right side of the Honorários header, as the web's on a phone: "⋯" with the OAB tables and the round "+"
 * with both creations. `newHonorario` opens the form with the filters on screen.
 */
export function HonorariosActions({ newHonorario }: { newHonorario: () => void }) {
  const colors = useColors();
  const [menu, setMenu] = useState<'tables' | 'new' | null>(null);
  const close = () => setMenu(null);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Mais ações de Honorários" onPress={() => setMenu('tables')} hitSlop={4}
        style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Icon name={{ ios: 'ellipsis', android: 'more_horiz' }} color={colors.mutedForeground} size={20} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Novo" onPress={() => setMenu('new')}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 })}>
        <Icon name={{ ios: 'plus', android: 'add' }} color={colors.primaryForeground} size={18} />
      </Pressable>
      <MenuSheet label="Tabelas OAB 2026" open={menu === 'tables'} onClose={close}
        items={oabTables.map(table => ({ label: `Tabela OAB-${table.uf}`, run: () => void WebBrowser.openBrowserAsync(table.source) }))} />
      <MenuSheet label="Novo" open={menu === 'new'} onClose={close} items={[
        { label: 'Novo honorário', run: newHonorario },
        { label: 'Nova proposta', run: () => router.push({ pathname: '/propostas', params: { nova: '1' } }) },
      ]} />
    </View>
  );
}
