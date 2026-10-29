'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { ExtraModule } from '@/lib/navigation';

const LockedModules = createContext<readonly ExtraModule[]>([]);

/** The extra modules the office does not have open, read once by the office layout. */
export function ModuleAccessProvider({ locked, children }: { locked: readonly ExtraModule[]; children: ReactNode }) {
  return <LockedModules.Provider value={locked}>{children}</LockedModules.Provider>;
}

/** Whether a part of another module, such as the case's Processos, may show; the server refuses it anyway. */
export function useModuleOpen(module: ExtraModule) {
  return !useContext(LockedModules).includes(module);
}

/** Every extra module the office does not have open, for menus that list them. */
export function useLockedModules(): readonly ExtraModule[] {
  return useContext(LockedModules);
}
