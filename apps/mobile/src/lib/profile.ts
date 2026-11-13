import type { OpenSession, ProfileCard, ProfileInput } from '@k5/contracts/profile';
import { apiJson } from './api';

/** The person's own profile, as the web's Perfil reads it. */
export const getProfile = async () => (await apiJson<{ profile: ProfileCard }>('/api/profile')).profile;

/** Saves "Sobre você"; the server checks the same limits as the form. */
export const saveProfile = async (fields: ProfileInput) =>
  (await apiJson<{ profile: ProfileCard }>('/api/profile', { method: 'PATCH', body: JSON.stringify(fields) })).profile;

/** Where the account is open now, the most recently used first. */
export const listSessions = async () => (await apiJson<{ sessions: OpenSession[] }>('/api/session/devices')).sessions;

/** Ends another of the person's sessions; this phone's own ends with "Sair". */
export async function endSession(sessionId: string) {
  await apiJson(`/api/session/devices/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
}

/** Takes the person's photo away; the two letters show in its place. A new photo is sent from the web for now. */
export const removePhoto = async () => (await apiJson<{ profile: ProfileCard }>('/api/profile/avatar', { method: 'DELETE' })).profile;
