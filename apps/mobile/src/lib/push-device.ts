import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { NativePushDeviceInput } from '@k5/contracts/notifications/contracts';
import { apiJson } from './api';

/**
 * Push on this phone for the signed-in account. The server's device list is the source of truth, as for a
 * browser: a sign-out or a revocation on the site turns the phone off, and the person turns it on again here.
 */
export type PushDevice =
  | { status: 'unavailable' }
  | { status: 'off'; canAsk: boolean }
  | { status: 'on'; subscriptionId: string };

type Subscription = { id: string; deviceId: string; state: string };
type Subscriptions = { subscriptions: Subscription[] };
type Token = Pick<NativePushDeviceInput, 'platform' | 'token'> & { apnsEnvironment?: 'sandbox' | 'production' };

const DEVICE_KEY = 'lume.push.device';
const CHANNEL_ID = 'default';
const MAX_LABEL = 120;
const ACTIVATION_FAILED = 'Não foi possível ativar as notificações neste aparelho. Tente novamente.';

/** A build made before expo-notifications has no native module; push does not exist there. */
const loadNotifications = () => (requireOptionalNativeModule('ExpoNotificationsEmitter') ? import('expo-notifications') : null);

/** Names this installation in the account's device list. Random, so it says nothing about the phone itself. */
async function deviceId() {
  const stored = await SecureStore.getItemAsync(DEVICE_KEY);
  if (stored) return stored;
  // Hermes has no crypto.randomUUID; the id only tells this account's devices apart.
  const created = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  await SecureStore.setItemAsync(DEVICE_KEY, created);
  return created;
}

const deviceLabel = () => (Constants.deviceName ?? (Platform.OS === 'ios' ? 'iPhone' : 'Android')).slice(0, MAX_LABEL);

/** The phone's token from Firebase or Apple. An iPhone also says which of Apple's two services issued it. */
async function readToken(Notifications: typeof import('expo-notifications')): Promise<Token | null> {
  const token = await Notifications.getDevicePushTokenAsync();
  if (typeof token.data !== 'string') return null;
  if (token.type === 'android') return { platform: 'android', token: token.data };
  if (token.type !== 'ios') return null;
  const { getIosPushNotificationServiceEnvironmentAsync } = await import('expo-application');
  const environment = await getIosPushNotificationServiceEnvironmentAsync();
  if (!environment) return null;
  return { platform: 'ios', token: token.data, apnsEnvironment: environment === 'production' ? 'production' : 'sandbox' };
}

/** What went up last in this run of the app, so a screen that only reads does not write the same token again. */
let uploaded: string | null = null;

async function upload(token: Token) {
  const { authorizationGeneration } = await apiJson<{ authorizationGeneration: number }>('/api/notifications/config');
  const body = { ...token, deviceId: await deviceId(), deviceLabel: deviceLabel(), authorizationGeneration };
  const result = await apiJson<Subscriptions>('/api/notifications/devices', { method: 'POST', body: JSON.stringify(body) });
  uploaded = token.token;
  return result;
}

const activeHere = (list: Subscription[], id: string) => list.find(item => item.deviceId === id && item.state === 'active') ?? null;

/**
 * What the server and the phone say now, without asking for anything. While the phone is on, its token
 * goes up again: Firebase and Apple may have changed it since the last time.
 */
export async function readPushDevice(): Promise<PushDevice> {
  const Notifications = await loadNotifications();
  if (!Notifications) return { status: 'unavailable' };
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return { status: 'off', canAsk: permission.canAskAgain };
  const { subscriptions } = await apiJson<Subscriptions>('/api/notifications/subscriptions');
  const current = activeHere(subscriptions, await deviceId());
  if (!current) return { status: 'off', canAsk: true };
  const token = await readToken(Notifications).catch(() => null);
  // The phone is on whatever happens here: a refresh that fails is tried again on the next read.
  if (token && token.token !== uploaded) await upload(token).catch(() => undefined);
  return { status: 'on', subscriptionId: current.id };
}

/** Asks the system for permission when it was not given yet, then registers the phone for this account. */
export async function activatePushDevice(): Promise<PushDevice> {
  const Notifications = await loadNotifications();
  if (!Notifications) return { status: 'unavailable' };
  // Android 13 only shows its permission prompt once the app has a channel.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'Avisos do Lume', importance: Notifications.AndroidImportance.DEFAULT });
  }
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return { status: 'off', canAsk: permission.canAskAgain };
  const token = await readToken(Notifications).catch(() => null);
  if (!token) throw new Error(ACTIVATION_FAILED);
  const current = activeHere((await upload(token)).subscriptions, await deviceId());
  if (!current) throw new Error(ACTIVATION_FAILED);
  return { status: 'on', subscriptionId: current.id };
}

/** Stops push on this phone for this account; the system's permission stays as it is. */
export async function deactivatePushDevice(subscriptionId: string): Promise<PushDevice> {
  await apiJson(`/api/notifications/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: 'DELETE' });
  uploaded = null;
  return { status: 'off', canAsk: true };
}

/**
 * Keeps the server's copy of the token current while the app runs: once per sign-in, and whenever Firebase
 * or Apple replace the token. Failures stay silent; the Perfil shows the state and lets the person retry.
 */
export function usePushDeviceSync(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    let subscription: { remove(): void } | null = null;
    let active = true;
    const sync = () => void readPushDevice().catch(() => undefined);
    sync();
    void loadNotifications()?.then((Notifications) => {
      if (active) subscription = Notifications.addPushTokenListener(sync);
    }).catch(() => undefined);
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [signedIn]);
}
