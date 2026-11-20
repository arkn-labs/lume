/**
 * The chat's "Modo de permissão", chosen beside the microphone. `complete` is the legacy
 * persisted value for "Por alçada": routine actions run, critical effects require Confirmar.
 */
export const permissionModes = ['manual', 'complete'] as const;
export type PermissionMode = (typeof permissionModes)[number];
export const DEFAULT_PERMISSION_MODE: PermissionMode = 'complete';
