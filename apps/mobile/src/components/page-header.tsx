import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { Glass, LIQUID_GLASS } from '@/components/glass';
import { Icon } from '@/components/icon';
import { NamedInput } from '@/components/named-input';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

export type PageSearch = {
  /** What a screen reader calls the field, as the web's aria-label: "Procurar em Clientes". */
  name: string;
  value: string;
  onChange: (value: string) => void;
};

export type PageTabs<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
};

/** The web's 28px title of a view on a phone: Lora at a normal weight, leading 1.1, tracking -0.025em. */
const TITLE_SIZE = 28;
const TAB_HEIGHT = 40;
const SEARCH_HEIGHT = 44;

/** The web's SearchField: a hairline box with the glass inside and "Procurar aqui" for a placeholder. */
export function PageSearchField({ name, value, onChange }: PageSearch) {
  const colors = useColors();
  return (
    <Glass flat={{ borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.md, paddingHorizontal: 10 }}
      style={[{ flex: 1, minHeight: SEARCH_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 8 }, LIQUID_GLASS && { borderRadius: SEARCH_HEIGHT / 2, paddingHorizontal: 14 }]}>
      <Icon name={{ ios: 'magnifyingglass', android: 'search' }} color={colors.mutedForeground} size={14} />
      <NamedInput name={name} placeholder="Procurar aqui" placeholderTextColor={colors.subtleForeground} value={value} onChangeText={onChange}
        returnKeyType="search" clearButtonMode="while-editing" autoCorrect={false}
        style={{ flex: 1, minHeight: SEARCH_HEIGHT - 2, paddingVertical: 0, fontSize: 16, color: colors.foreground }} />
    </Glass>
  );
}

/** The web's section tabs: 40px tall, the chosen one in medium weight over a 2px ink rule that covers the strip's hairline. */
export function UnderlineTabs<T extends string>({ label, value, options, onChange }: PageTabs<T>) {
  const colors = useColors();
  return (
    <View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.border }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View accessibilityRole="tablist" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 18 }}>
          {options.map(option => {
            const selected = option.value === value;
            return (
              <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(option.value)}
                style={({ pressed }) => ({ height: TAB_HEIGHT, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                <Text style={{ color: selected ? colors.foreground : colors.mutedForeground, fontSize: 14, fontWeight: selected ? '500' : '400' }}>{option.label}</Text>
                {selected ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: colors.foreground }} /> : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

/**
 * The header of an office view, as the web's on a phone (canvas-page viewTitle, OfficeNavigation): the title in Lora
 * with the round "+" on the right, then the search with its `tools` beside it, then the underlined tabs.
 * `create` is the "+": a NewMenu or a NewButton. `tools` sit before the search and `aside` after it (the grid and list
 * switch). `children` follow the tabs.
 */
export function PageHeader<T extends string>({ title, create, search, tools, aside, tabs, children }: {
  title: string;
  create?: ReactNode;
  search?: PageSearch;
  tools?: ReactNode;
  aside?: ReactNode;
  tabs?: PageTabs<T>;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8, gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: TITLE_SIZE, lineHeight: Math.round(TITLE_SIZE * 1.1) + 2, letterSpacing: -0.7 }}>{title}</Text>
        {create}
      </View>
      {search || tools || aside || tabs ? (
        <View style={{ gap: 8 }}>
          {search || tools || aside ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {tools}
              {search ? <PageSearchField {...search} /> : null}
              {aside}
            </View>
          ) : null}
          {tabs ? <UnderlineTabs {...tabs} /> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}
