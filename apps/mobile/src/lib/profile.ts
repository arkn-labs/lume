import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import type { AuthFailure } from '@k5/contracts/account-access';
import { avatarSize, type OpenSession, type ProfileCard, type ProfileInput } from '@k5/contracts/profile';
import type { UsageMeter } from '@k5/contracts/usage-meter';
import { apiJson } from './api';
import { authClient } from './auth';
import { downloadWithSession, postFile } from './case-files';
import { SERVER_URL } from './config';

/**
 * Better Auth's /change-email, as the web's Acesso calls it: the server's hook checks the current password first.
 * Returns the server's refusal, or null when the request was taken.
 */
export async function changeEmail(newEmail: string, currentPassword: string): Promise<AuthFailure> {
  const { error } = await authClient.$fetch('/change-email', { method: 'POST', body: { newEmail, currentPassword } });
  return error ?? null;
}

/** Better Auth's /change-password. Ending the other sessions gives this phone a new one, which the session store keeps. */
export async function changePassword(input: { currentPassword: string; newPassword: string; revokeOtherSessions: boolean }): Promise<AuthFailure> {
  const { error } = await authClient.changePassword(input);
  return error ?? null;
}

/** The person's own profile, as the web's Perfil reads it. */
export const getProfile = async () => (await apiJson<{ profile: ProfileCard }>('/api/profile')).profile;

/** Saves "Sobre você"; the server checks the same limits as the form. */
export const saveProfile = async (fields: ProfileInput) =>
  (await apiJson<{ profile: ProfileCard }>('/api/profile', { method: 'PATCH', body: JSON.stringify(fields) })).profile;

/** How much of the AI usage limit is taken, as Perfil → Uso shows it on the web. */
export const getUsage = async () => (await apiJson<{ meter: UsageMeter }>('/api/profile/usage')).meter;

/** Where the account is open now, the most recently used first. */
export const listSessions = async () => (await apiJson<{ sessions: OpenSession[] }>('/api/session/devices')).sessions;

/** Ends another of the person's sessions; this phone's own ends with "Sair". */
export async function endSession(sessionId: string) {
  await apiJson(`/api/session/devices/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
}

/** How much the photo is compressed: a 256-pixel JPEG at this quality stays far under the server's 512 KB. */
const PHOTO_QUALITY = 0.85;

/** False on a build from before the module that shrinks pictures: there, the photo is still sent from the web. */
export const canSendPhoto = () => Boolean(requireOptionalNativeModule('ExpoImageManipulator'));

/** The largest centred square of a picture, for a picker that did not crop it. */
function centredSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { originX: Math.round((width - side) / 2), originY: Math.round((height - side) / 2), width: side, height: side };
}

/**
 * Asks for a picture from the phone's photos, cropped to a square, and sends it as the person's photo at the size
 * the web sends. Null when the person gives up.
 */
export async function sendPhoto(): Promise<ProfileCard | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;
  const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
  const square = asset.width === asset.height ? [] : [{ crop: centredSquare(asset.width, asset.height) }];
  const photo = await manipulateAsync(asset.uri, [...square, { resize: { width: avatarSize, height: avatarSize } }], { compress: PHOTO_QUALITY, format: SaveFormat.JPEG });
  return (await postFile<{ profile: ProfileCard }>('/api/profile/avatar', { uri: photo.uri, name: 'foto.jpg', mimeType: 'image/jpeg' }, {})).profile;
}

/** Takes the person's photo away; the two letters show in its place. */
export const removePhoto = async () => (await apiJson<{ profile: ProfileCard }>('/api/profile/avatar', { method: 'DELETE' })).profile;

/**
 * The office's data as the web's "Exportar dados" downloads it: one ZIP with the records and the original of each
 * Cofre file, kept in the cache to hand to another app. The server writes the export in the office's activity.
 */
export function exportOfficeData() {
  const folder = new Directory(Paths.cache, 'exportacao');
  folder.create({ idempotent: true, intermediates: true });
  const target = new File(folder, `lume-exportacao-${new Date().toISOString().slice(0, 10)}.zip`);
  if (target.exists) target.delete();
  return downloadWithSession(`${SERVER_URL}/api/office/export`, target);
}
