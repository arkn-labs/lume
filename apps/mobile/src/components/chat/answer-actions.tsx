import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icon';
import { AlertText } from '@/components/alert-text';
import { useColors } from '@/lib/theme';

/** How long the copy button shows the tick, as the reader's "Copiado". */
const COPIED_MS = 2000;

type IconName = { ios: string; android: string };

function ActionButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <Icon name={icon as never} color={colors.mutedForeground} size={16} />
    </Pressable>
  );
}

/**
 * The web's actions under an answer: "Copiar resposta" and "Gerar novamente". The app offers the second only on
 * the newest answer, since a new answer to an earlier question drops everything after it.
 */
export function AnswerActions({ text, onRegenerate }: { text: string; onRegenerate?: () => void }) {
  const colors = useColors();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    setFailed(false);
    try {
      // An answer can quote a client's data: Android keeps it out of the keyboard's clipboard previews.
      await Clipboard.setStringAsync(text, { android: { isSensitive: true } });
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setFailed(true);
    }
  }

  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 4, marginLeft: -8 }}>
        <ActionButton label={copied ? 'Resposta copiada' : 'Copiar resposta'} icon={copied ? { ios: 'checkmark', android: 'check' } : { ios: 'doc.on.doc', android: 'content_copy' }} onPress={() => void copy()} />
        {onRegenerate ? <ActionButton label="Gerar novamente" icon={{ ios: 'arrow.clockwise', android: 'refresh' }} onPress={onRegenerate} /> : null}
      </View>
      {failed ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>Não foi possível copiar a resposta. Selecione o texto e copie.</AlertText> : null}
    </View>
  );
}
