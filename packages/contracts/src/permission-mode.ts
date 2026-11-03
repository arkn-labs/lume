/**
 * The chat's "Modo de permissão", chosen beside the microphone. `manual` makes each action that
 * changes something wait for Confirmar; `complete` runs it with the person's full access.
 */
export const permissionModes = ['manual', 'complete'] as const;
export type PermissionMode = (typeof permissionModes)[number];
export const DEFAULT_PERMISSION_MODE: PermissionMode = 'complete';
