import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { DEFAULT_PERMISSION_MODE, permissionModes, type PermissionMode } from '@k5/contracts/permission-mode';

const KEY = 'lume-permission-mode';
const listeners = new Set<() => void>();
let current: PermissionMode = DEFAULT_PERMISSION_MODE;
// Set once the person chooses, so a late read of the stored mode does not undo that choice.
let written = false;

/** The same choice as on the web: Manual asks before each action that changes something, Completo acts alone. */
export const PERMISSION_MODE_OPTIONS: Record<PermissionMode, { label: string; detail: string }> = {
  manual: { label: 'Manual', detail: 'Pede sua confirmação antes de cada ação que altera algo.' },
  complete: { label: 'Completo', detail: 'Age direto, com todos os seus acessos, sem pedir confirmação.' },
};

// The phone keeps the choice between launches; until it is read, messages use the default, as on the web.
void SecureStore.getItemAsync(KEY).then(stored => {
  const mode = permissionModes.find(value => value === stored);
  if (mode && !written && mode !== current) {
    current = mode;
    listeners.forEach(listener => listener());
  }
}, () => undefined);

/** The mode every message the person sends carries. */
export function readPermissionMode(): PermissionMode {
  return current;
}

export function writePermissionMode(mode: PermissionMode) {
  written = true;
  current = mode;
  listeners.forEach(listener => listener());
  void SecureStore.setItemAsync(KEY, mode).catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePermissionMode() {
  return useSyncExternalStore(subscribe, readPermissionMode);
}
