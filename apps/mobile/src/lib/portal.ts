import { Directory, File, Paths } from 'expo-file-system';
import type { PortalInvitation, PortalManage } from '@k5/contracts/client-portal/contracts';
import type { PortalThread, PortalWork } from '@k5/contracts/client-portal/work-contracts';
import { apiJson } from './api';
import { downloadWithSession } from './case-files';
import { SERVER_URL } from './config';

/** The web's `/api/client-portal/manage`: one POST per operation, as the web's PortalManager sends them. */
const MANAGE = '/api/client-portal/manage';
const base = (clientId: string) => `${MANAGE}/${encodeURIComponent(clientId)}`;
const mutate = <T>(operation: string, data: object) => apiJson<T>(MANAGE, { method: 'POST', body: JSON.stringify({ operation, data }) });

/**
 * The portal's writes take a UUID as their idempotency key; Hermes has no crypto.randomUUID, and the key
 * only has to be unique to the attempt, so a random version-4 shape is enough.
 */
export function newPortalKey() {
  const hex = (count: number) => Array.from({ length: count }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${'89ab'[Math.floor(Math.random() * 4)]}${hex(3)}-${hex(12)}`;
}

/** The access and the published files, and the signatures, tasks and unread count, as the web reads both at once. */
export async function loadPortal(clientId: string) {
  const [manage, work] = await Promise.all([
    apiJson<PortalManage>(`${MANAGE}?clientId=${encodeURIComponent(clientId)}`),
    apiJson<PortalWork>(`${base(clientId)}/work`),
  ]);
  return { manage, work };
}

/** A first invitation, or one to another e-mail, against the access's version (0 when there is none). */
export const invitePortal = (clientId: string, email: string, version: number) => mutate<PortalInvitation>('invite', { clientId, email, version });
export const resendPortalInvite = (clientId: string, version: number) => mutate<PortalInvitation>('resend', { clientId, version });
/** Ends the client's portal sessions at once. */
export const revokePortal = (clientId: string, version: number) => mutate<PortalManage>('revoke', { clientId, version });

/** The invitation's link as the client opens it: on the Lume's site, not in the app. */
export const invitationLink = (path: string) => new URL(path, SERVER_URL).href;

export type TaskInput = { title: string; description: string; dueOn: string | null; wantsFile: boolean };
export const createPortalTask = (clientId: string, task: TaskInput, idempotencyKey: string) =>
  mutate('create-task', { clientId, title: task.title, description: task.description, ...(task.dueOn ? { dueOn: task.dueOn } : {}), wantsFile: task.wantsFile, idempotencyKey });
export const movePortalTask = (operation: 'cancel-task' | 'reopen-task', clientId: string, task: { id: string; version: number }) =>
  mutate(operation, { clientId, taskId: task.id, version: task.version });

export const loadThread = (clientId: string) => apiJson<PortalThread>(`${base(clientId)}/messages`);
export const sendPortalMessage = (clientId: string, body: string, idempotencyKey: string) => mutate('send-message', { clientId, body, idempotencyKey });
export const markPortalRead = (clientId: string) => mutate('mark-read', { clientId });

/** A file the client attached to a task, downloaded with the session into its own cache folder. */
export function downloadPortalFile(file: { id: string; name: string; url: string }) {
  const folder = new Directory(Paths.cache, `portal-${file.id}`);
  folder.create({ idempotent: true, intermediates: true });
  return downloadWithSession(`${SERVER_URL}${file.url}`, new File(folder, file.name.replace(/[\\/:*?"<>|]/g, '_')));
}
