import { NO_MINIMUM_VERSION, isStoreUrl, isVersion, type MobilePlatform, type MobileVersionPolicy } from '@k5/contracts/mobile-version';

const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=software.lume.app';

/** A mistyped value must not lock every phone out or break the answer: its default stands and the log says so. */
function configured<T>(name: string, platform: MobilePlatform, value: string | undefined, valid: (value: string) => boolean, fallback: T): string | T {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  if (valid(trimmed)) return trimmed;
  console.error(JSON.stringify({ event: 'mobile_version_setting_invalid', setting: name, platform }));
  return fallback;
}

function policy(): MobileVersionPolicy {
  return {
    ios: {
      minimumVersion: configured('minimumVersion', 'ios', process.env.MOBILE_MIN_VERSION_IOS, isVersion, NO_MINIMUM_VERSION),
      // The App Store page has a numeric id that exists only after the app is created there.
      storeUrl: configured('storeUrl', 'ios', process.env.MOBILE_STORE_URL_IOS, isStoreUrl, null),
    },
    android: {
      minimumVersion: configured('minimumVersion', 'android', process.env.MOBILE_MIN_VERSION_ANDROID, isVersion, NO_MINIMUM_VERSION),
      storeUrl: configured('storeUrl', 'android', process.env.MOBILE_STORE_URL_ANDROID, isStoreUrl, ANDROID_STORE_URL),
    },
  };
}

/** The oldest app version each store's build may still run. No session: the app asks before sign-in. */
export function GET() {
  return Response.json(policy(), { headers: { 'Cache-Control': 'no-store' } });
}
