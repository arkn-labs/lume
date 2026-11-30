import { requireOptionalNativeModule } from 'expo';
import { router } from 'expo-router';
import { useEffect } from 'react';
import type { NotificationResponse } from 'expo-notifications';

const NOTIFICATION_ID = /^[\w-]{1,128}$/;

type Carrier = { notificationId?: unknown };

/**
 * The Lume notification a tapped push stands for. The server puts its id in FCM's data and beside APNs'
 * aps block; Expo surfaces it in the content's data or, for a push it did not send, in the raw trigger.
 */
export function notificationIdOf(response: NotificationResponse): string | null {
  const { content, trigger } = response.notification.request;
  const raw = trigger as { payload?: Carrier; remoteMessage?: { data?: Carrier } } | null;
  const candidates = [(content.data as Carrier | null)?.notificationId, raw?.payload?.notificationId, raw?.remoteMessage?.data?.notificationId];
  const id = candidates.find((value): value is string => typeof value === 'string' && NOTIFICATION_ID.test(value));
  return id ?? null;
}

/**
 * Opens the screen a tapped push leads to, both while the app runs and when the tap launched it.
 * It waits for a session: a tap while signed out opens once the person signs in. A build made before
 * expo-notifications has no native module, so the hook does nothing there instead of crashing.
 */
export function usePushTaps(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn || !requireOptionalNativeModule('ExpoNotificationsEmitter')) return;
    let active = true;
    let subscription: { remove(): void } | null = null;
    // The tap that launched the app can arrive both as the last response and through the listener.
    const opened = new Set<string>();
    void import('expo-notifications').then(async (Notifications) => {
      if (!active) return;
      const open = (response: NotificationResponse) => {
        const key = `${response.notification.request.identifier}:${response.actionIdentifier}`;
        const id = notificationIdOf(response);
        if (!active || !id || opened.has(key)) return;
        opened.add(key);
        router.push({ pathname: '/notificacao/[id]', params: { id } });
        // Expo keeps the last tap until cleared; a later sign-in on this phone must not open it again.
        Notifications.clearLastNotificationResponse();
      };
      subscription = Notifications.addNotificationResponseReceivedListener(open);
      const launched = await Notifications.getLastNotificationResponseAsync();
      if (launched) open(launched);
    }).catch(() => { /* A push that cannot be read opens the app on its first screen, as without this hook. */ });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [signedIn]);
}
