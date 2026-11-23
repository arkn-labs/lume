import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';

/** The bar turns brand from here, where the limit starts to need the person, as on the web. */
const NEAR_LIMIT_PERCENT = 90;

/** A block of Personalizar Lume, as the web's: the heading with its short description and meter, then the content. */
export function SettingsSection({ title, description, meter, children }: { title: string; description: string; meter?: ReactNode; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{description}</Text>
      </View>
      {meter}
      {children}
    </View>
  );
}

/** How much of a limit is taken: the figure and a thin bar. `caption` says what happens past the limit. */
export function UsageBar({ label, used, limit, valueText = `${used.toLocaleString('pt-BR')} de ${limit.toLocaleString('pt-BR')}`, caption }: {
  label: string; used: number; limit: number; valueText?: string; caption?: string;
}) {
  const colors = useColors();
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{label}</Text>
        <Text style={{ color: colors.foreground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{valueText}</Text>
      </View>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: limit, now: Math.min(used, limit), text: valueText }}
        style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.muted }}>
        <View style={{ height: '100%', width: `${percent}%`, borderRadius: 3, backgroundColor: percent >= NEAR_LIMIT_PERCENT ? colors.brand : colors.foreground }} />
      </View>
      {caption ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{caption}</Text> : null}
    </View>
  );
}

/** A quiet block for a section with nothing in it: what it is for, and the action that fills it. */
export function EmptyState({ title, children, action }: { title: string; children: string; action?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 12, borderRadius: tokens.radii.lg, backgroundColor: colors.muted, padding: 16 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{children}</Text>
      </View>
      {action}
    </View>
  );
}
