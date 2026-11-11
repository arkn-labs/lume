import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { MOBILE_VERSION_PATH, isBelowMinimum, mobileVersionPolicy } from '@k5/contracts/mobile-version';
import { SERVER_URL } from './config';

/** Whether the server still accepts this build. Only a refusal from the server blocks the app. */
export type VersionGate =
  | { state: 'checking' }
  | { state: 'supported' }
  | { state: 'outdated'; storeUrl: string | null };

/** The version in app.json, which is the one the stores show. */
export const APP_VERSION = Constants.expoConfig?.version ?? '';

/** How long the splash waits for the answer before the app opens without it. */
const ANSWER_WAIT_MS = 2500;

/** The server's verdict on this build, or null when it gave none (offline, an error, an unexpected body). */
async function askServer(): Promise<VersionGate | null> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    const response = await fetch(`${SERVER_URL}${MOBILE_VERSION_PATH}`, { credentials: 'omit' });
    if (!response.ok) return null;
    const policy = mobileVersionPolicy.safeParse(await response.json());
    if (!policy.success) return null;
    const { minimumVersion, storeUrl } = policy.data[Platform.OS];
    return isBelowMinimum(APP_VERSION, minimumVersion) ? { state: 'outdated', storeUrl } : { state: 'supported' };
  } catch {
    return null;
  }
}

/**
 * Asks on launch and each time the app returns to the foreground: a phone keeps the app open for days,
 * and coming back from the store with the update pending has to be read again.
 */
export function useVersionGate(): VersionGate {
  const [gate, setGate] = useState<VersionGate>({ state: 'checking' });
  useEffect(() => {
    let active = true;
    // Without an answer the last verdict stands, and a first launch opens the app.
    const settle = (answer: VersionGate | null) => {
      if (active) setGate(current => answer ?? (current.state === 'checking' ? { state: 'supported' } : current));
    };
    let newestCheck = 0;
    // Two checks can overlap; a slow answer to the older one must not undo the newer verdict.
    const check = () => {
      const id = ++newestCheck;
      void askServer().then(answer => { if (id === newestCheck) settle(answer); });
    };
    check();
    const wait = setTimeout(() => settle(null), ANSWER_WAIT_MS);
    const subscription = AppState.addEventListener('change', status => { if (status === 'active') check(); });
    return () => {
      active = false;
      clearTimeout(wait);
      subscription.remove();
    };
  }, []);
  return gate;
}
