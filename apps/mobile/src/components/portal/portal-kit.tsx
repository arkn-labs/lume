import { useCallback, useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { clockTime } from '@k5/contracts/agenda';
import { ApiRequestError } from '@/lib/api';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

/** "05/11/2026, 14:30", as the web's portal writes an instant. */
export const dateTime = (instant: string) => `${new Date(instant).toLocaleDateString('pt-BR')}, ${clockTime(instant)}`;
/** A calendar date at noon, so the time zone never moves the day. */
export const dayLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR');

/**
 * One action at a time with its pending flag, error and notice, as the web's useAction: a second tap
 * is ignored while the first runs.
 */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const running = useRef(false);
  const run = useCallback(async (action: () => Promise<string | void>) => {
    if (running.current) return false;
    running.current = true;
    setPending(true); setError(''); setNotice('');
    try {
      const done = await action();
      if (typeof done === 'string') setNotice(done);
      return true;
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível concluir. Tente novamente.');
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }, []);
  return { pending, error, notice, run, setError };
}

/** The error in the destructive colour, or the notice, under the action that produced it. */
export function ActionResult({ error, notice }: { error: string; notice: string }) {
  const colors = useColors();
  if (error) return <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText>;
  return notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null;
}

/** The web's outline and ghost buttons: a bordered one, or the text alone for a row's action. */
export function QuietButton({ label, onPress, disabled = false, bare = false, accessibilityLabel }: { label: string; onPress: () => void; disabled?: boolean; bare?: boolean; accessibilityLabel?: string }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} hitSlop={bare ? 4 : 0}
      style={({ pressed }) => ({
        minHeight: bare ? 40 : 48, alignSelf: bare ? 'flex-start' : 'stretch', justifyContent: 'center', alignItems: 'center', paddingHorizontal: bare ? 4 : 16,
        borderRadius: tokens.radii.md, borderWidth: bare ? 0 : 1, borderColor: colors.input, backgroundColor: pressed ? colors.accent : 'transparent', opacity: disabled ? 0.45 : 1,
      })}>
      <Text style={{ color: bare ? colors.brandInk : colors.foreground, fontSize: bare ? 15 : 16, fontWeight: bare ? '400' : '500' }}>{label}</Text>
    </Pressable>
  );
}
