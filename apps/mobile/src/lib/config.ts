/** The Lume server the app talks to; a development build points it at a local instance. */
export const SERVER_URL = (process.env.EXPO_PUBLIC_LUME_URL ?? 'https://lume.software').replace(/\/$/, '');

/** The Origin the server trusts for the app's writes (apps/web/src/lib/trusted-origins.ts). */
export const APP_ORIGIN = 'lume://';
