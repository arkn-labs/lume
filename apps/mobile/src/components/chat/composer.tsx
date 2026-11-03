import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { useColors } from '@/lib/theme';

/** The message field. While a turn runs, its button stops the turn instead of sending. */
export function Composer({ running, disabled = false, onSend, onStop }: { running: boolean; disabled?: boolean; onSend: (text: string) => void; onStop: () => void }) {
  const colors = useColors();
  const [text, setText] = useState('');
  const canSend = !disabled && !running && text.trim().length > 0;

  function send() {
    if (!canSend) return;
    onSend(text.trim());
    setText('');
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
      <TextInput
        accessibilityLabel="Mensagem para o Lume"
        placeholder="Pergunte ao Lume"
        placeholderTextColor={colors.subtleForeground}
        value={text}
        onChangeText={setText}
        multiline
        style={{ flex: 1, minHeight: 44, maxHeight: 160, borderWidth: 1, borderColor: colors.input, borderRadius: tokens.radii.lg, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, fontSize: 16, color: colors.foreground, backgroundColor: colors.card }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={running ? 'Parar resposta' : 'Enviar'}
        accessibilityState={{ disabled: !running && !canSend }}
        disabled={!running && !canSend}
        onPress={running ? onStop : send}
        style={{ minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: running || canSend ? colors.primary : colors.muted }}
      >
        <Text style={{ color: running || canSend ? colors.primaryForeground : colors.subtleForeground, fontSize: 15, fontWeight: '600' }}>{running ? 'Parar' : 'Enviar'}</Text>
      </Pressable>
    </View>
  );
}
