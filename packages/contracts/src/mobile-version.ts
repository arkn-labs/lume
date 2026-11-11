import { z } from 'zod';

/** Public, so the app can ask before anyone signs in. */
export const MOBILE_VERSION_PATH = '/api/mobile/version';

/** The minimum that refuses no version: the server's answer until one is configured. */
export const NO_MINIMUM_VERSION = '0.0.0';

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

const platformPolicy = z.object({
  minimumVersion: z.string().regex(VERSION),
  /** The page the update button opens; null while the app has no page in that store. */
  storeUrl: z.url({ protocol: /^https$/ }).nullable(),
});

/**
 * The oldest app version the server still accepts, per store: a review can hold one platform back,
 * so each has its own minimum.
 */
export const mobileVersionPolicy = z.object({ ios: platformPolicy, android: platformPolicy });
export type MobileVersionPolicy = z.infer<typeof mobileVersionPolicy>;
export type MobilePlatform = keyof MobileVersionPolicy;

export function isVersion(value: string): boolean {
  return VERSION.test(value);
}

function parts(version: string): number[] | null {
  const match = VERSION.exec(version);
  return match ? match.slice(1).map(Number) : null;
}

/** Whether `version` is older than `minimum`. A version that is not `major.minor.patch` is never refused. */
export function isBelowMinimum(version: string, minimum: string): boolean {
  const current = parts(version);
  const required = parts(minimum);
  if (!current || !required) return false;
  const differing = current.findIndex((part, index) => part !== required[index]);
  return differing !== -1 && current[differing] < required[differing];
}
