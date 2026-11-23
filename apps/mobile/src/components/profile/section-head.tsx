import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

/** The web's ProfileSectionHead: the section's name in Lora at 20px and, on its own line, what it is for. */
export function ProfileSectionHead({ title, children }: { title: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 20, letterSpacing: -0.3 }}>{title}</Text>
      {children ? <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 23 }}>{children}</Text> : null}
    </View>
  );
}

/** A part inside a section, as the web's h3: "Exportar dados", "Excluir conta e escritório". */
export function ProfilePartHead({ title, children }: { title: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{title}</Text>
      {children ? <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{children}</Text> : null}
    </View>
  );
}
