import type * as SentrySdk from '@sentry/react-native';
import { scrubBreadcrumb, scrubEvent } from '@k5/contracts/mobile-error-privacy';
import { ApiRequestError } from './api';
import { CheckedRequestError } from './checked-request';

const DSN = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();

/** A development build reports only when asked to, as the site does with NEXT_PUBLIC_SENTRY_ENABLED. */
const REPORTS = Boolean(DSN) && (!__DEV__ || process.env.EXPO_PUBLIC_SENTRY_ENABLED === 'true');

/** These errors carry the message the server answered with, which can name a client or a case. */
function carriesServerText(error: unknown): boolean {
  return error instanceof ApiRequestError || error instanceof CheckedRequestError;
}

/**
 * Sends the app's errors to Sentry when the build has EXPO_PUBLIC_SENTRY_DSN; without it nothing is
 * loaded or sent. Errors only: no person, session, screenshot, replay or performance data.
 */
export function startErrorReporting() {
  if (!REPORTS) return;
  // Required here so a build without a DSN never evaluates the SDK.
  const Sentry = require('@sentry/react-native') as typeof SentrySdk;
  Sentry.init({
    dsn: DSN,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    enableAutoSessionTracking: false,
    enableCaptureFailedRequests: false,
    // tracesSampleRate and the replay rates stay unset: any number, even 0, installs their integrations.
    // No request to the Lume server or anyone else carries Sentry's trace headers.
    tracePropagationTargets: [],
    // A native crash report skips beforeSend, and iOS would put each request's full URL in it.
    enableNetworkBreadcrumbs: false,
    // A build made before the SDK was added has no native half; reporting then works from JS alone, without the alert.
    enableNativeNagger: false,
    beforeBreadcrumb: scrubBreadcrumb,
    beforeSend: (event, hint) => scrubEvent(event, { serverText: carriesServerText(hint.originalException) }),
  });
}
