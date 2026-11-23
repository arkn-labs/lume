import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { AlertText } from '@/components/alert-text';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';

/** A quiet line in place of a section's content: loading, empty, or a failure read aloud. */
export function Quiet({ children, alert }: { children: string; alert?: boolean }) {
  const colors = useColors();
  return alert
    ? <AlertText style={{ color: colors.mutedForeground, fontSize: 14 }}>{children}</AlertText>
    : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{children}</Text>;
}

/** A section of Início, as the web's CanvasSection: the title in Lora and, at the right, its link or action. */
export function Section({ title, action, children }: { title: string; action?: { label: string; onPress: () => void; busy?: boolean }; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.foreground, fontSize: 20 }}>
          {title}
        </Text>
        {action ? (
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: action.busy, busy: action.busy }} disabled={action.busy} onPress={action.onPress} hitSlop={8}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 22, backgroundColor: pressed ? colors.accent : 'transparent' })}>
            <Text style={{ color: colors.foreground, fontSize: 14 }}>{action.label}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}
