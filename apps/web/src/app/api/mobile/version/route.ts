import { NO_MINIMUM_VERSION, isVersion, mobileVersionPolicy, type MobilePlatform, type MobileVersionPolicy } from '@k5/contracts/mobile-version';

const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=software.lume.app';

/** A mistyped minimum must not lock every phone out, so it refuses no version and says so in the log. */
function minimumVersion(platform: MobilePlatform, configured: string | undefined): string {
  const version = configured?.trim();
  if (!version) return NO_MINIMUM_VERSION;
  if (isVersion(version)) return version;
  console.error(JSON.stringify({ event: 'mobile_minimum_version_invalid', platform }));
  return NO_MINIMUM_VERSION;
}

function policy(): MobileVersionPolicy {
  return {
    ios: {
      minimumVersion: minimumVersion('ios', process.env.MOBILE_MIN_VERSION_IOS),
      // The App Store page has a numeric id that exists only after the app is created there.
      storeUrl: process.env.MOBILE_STORE_URL_IOS?.trim() || null,
    },
    android: {
      minimumVersion: minimumVersion('android', process.env.MOBILE_MIN_VERSION_ANDROID),
      storeUrl: process.env.MOBILE_STORE_URL_ANDROID?.trim() || ANDROID_STORE_URL,
    },
  };
}

/** The oldest app version each store's build may still run. No session: the app asks before sign-in. */
export function GET() {
  const parsed = mobileVersionPolicy.safeParse(policy());
  if (parsed.success) return Response.json(parsed.data, { headers: { 'Cache-Control': 'no-store' } });
  console.error(JSON.stringify({ event: 'mobile_version_policy_invalid' }));
  return Response.json({ error: 'Configuração de versão do app inválida.' }, { status: 500 });
}
