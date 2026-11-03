import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { SERVER_URL } from './config';

/** The session cookie lives in the device's secure storage; the server stays the source of truth. */
export const authClient = createAuthClient({
  baseURL: `${SERVER_URL}/api/auth`,
  plugins: [expoClient({ scheme: 'lume', storagePrefix: 'lume', storage: SecureStore })],
});
