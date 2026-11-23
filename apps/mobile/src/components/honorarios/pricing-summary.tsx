import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { money, type HonorarioPricing } from '@k5/contracts/honorarios';
import { Fact } from '@/components/fact';
import { useColors } from '@/lib/theme';

/** The OAB table comes in the server's answer: only a web address opens. */
const HTTPS = /^https:\/\//i;

/**
 * The web's "Formação dos honorários", folded like its <details>: what the contract and the success fee add up to,
 * each component's formula, the scope and payment terms, the OAB reference, the warnings, the split and the reasons.
 * A proposal shows it unfolded, as the web's proposal page does.
 */
export function PricingSummary({ pricing, folded = true }: { pricing: HonorarioPricing; folded?: boolean }) {
  const colors = useColors();
  const [opened, setOpen] = useState(false);
  const open = opened || !folded;
  const muted = (text: string, small = false) => <Text selectable style={{ color: colors.mutedForeground, fontSize: small ? 13 : 15 }}>{text}</Text>;
  const plain = (text: string) => <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{text}</Text>;
  const { reference, terms } = pricing;
  return (
    <View style={{ paddingTop: 20, gap: 8 }}>
      {folded ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} hitSlop={4}
        style={({ pressed }) => ({ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>{open ? '▾' : '▸'}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Formação dos honorários</Text>
      </Pressable> : null}
      {open ? (
        <View style={{ gap: 8 }}>
          <View>
            <Fact label="Contratação" value={money(pricing.contractedCents)} />
            <Fact label="Êxito estimado" value={money(pricing.contingentCents)} />
            <Fact label="Total estimado" value={money(pricing.totalCents)} />
          </View>
          {pricing.components.map((item, index) => (
            <Text key={index} selectable style={{ color: colors.foreground, fontSize: 15 }}>
              {item.label}: <Text style={{ color: colors.mutedForeground }}>{item.formula}</Text> = {money(item.totalCents)}.
            </Text>
          ))}
          {muted(terms.scope)}
          {muted(terms.paymentTerms)}
          {reference ? (
            <Pressable accessibilityRole="link" onPress={() => { if (HTTPS.test(reference.source)) Linking.openURL(reference.source).catch(() => undefined); }} hitSlop={4}>
              <Text style={{ color: colors.brandInk, fontSize: 15, textDecorationLine: 'underline' }}>
                OAB-{reference.uf} 2026 · {reference.code} · {reference.label}: {money(reference.fixedCents)}{reference.percent ? `; ${reference.percent}` : ''}
              </Text>
            </Pressable>
          ) : null}
          {pricing.warnings.map((warning, index) => <View key={index}>{muted(warning, true)}</View>)}
          {terms.allocations.map((allocation, index) => <View key={index}>{plain(`Rateio previsto: ${allocation.name}, ${allocation.percent}%.`)}</View>)}
          {terms.justification ? plain(`Justificativa: ${terms.justification}`) : null}
        </View>
      ) : null}
    </View>
  );
}
