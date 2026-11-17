import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { activatePushDevice, deactivatePushDevice, readPushDevice, type PushDevice } from '@/lib/push-device';

const failure = (cause: unknown) => (cause instanceof Error && cause.message ? cause.message : 'Não foi possível concluir. Tente novamente.');

/**
 * Push on this phone as a screen shows it: read on every focus (coming back from the system's settings shows
 * the state as it is now), and the taps that change it. Shared by Perfil's switch and the Notificações invite.
 */
export function usePushDevice() {
  const [device, setDevice] = useState<PushDevice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A tap wins: a read that started before it is dropped, and none starts while it runs.
  const generation = useRef(0);
  const acting = useRef(false);

  /** Resolves to the new state, or null when it failed or a later call replaced it. */
  const run = useCallback(async (action: () => Promise<PushDevice>, tapped: boolean): Promise<PushDevice | null> => {
    if (acting.current) return null;
    const current = ++generation.current;
    acting.current = tapped;
    if (tapped) setBusy(true);
    setError('');
    try {
      const next = await action();
      if (current !== generation.current) return null;
      setDevice(next);
      return next;
    } catch (cause) {
      if (current === generation.current) setError(failure(cause));
      return null;
    } finally {
      if (tapped) {
        acting.current = false;
        setBusy(false);
      }
    }
  }, []);
  useFocusEffect(useCallback(() => { void run(readPushDevice, false); }, [run]));

  return {
    device,
    busy,
    error,
    retry: () => run(readPushDevice, true),
    activate: () => run(activatePushDevice, true),
    deactivate: (subscriptionId: string) => run(() => deactivatePushDevice(subscriptionId), true),
    openSettings: () => void Linking.openSettings().catch(() => setError('Não foi possível abrir os ajustes do aparelho.')),
  };
}
