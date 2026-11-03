"use client";

import { useSyncExternalStore } from "react";
import { CaretDownIcon, CheckIcon, LightningIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Hint } from "@/components/ui/tooltip";
import { DEFAULT_PERMISSION_MODE, permissionModes, type PermissionMode } from "@k5/contracts/permission-mode";
import { cn } from "@/lib/utils";

const KEY = "lume-permission-mode";
const listeners = new Set<() => void>();

/** The mode this browser keeps; every message the person sends carries it. */
export function readPermissionMode(): PermissionMode {
  try {
    const stored = window.localStorage.getItem(KEY);
    return permissionModes.find(mode => mode === stored) ?? DEFAULT_PERMISSION_MODE;
  } catch { return DEFAULT_PERMISSION_MODE; }
}

export function writePermissionMode(mode: PermissionMode) {
  try { window.localStorage.setItem(KEY, mode); } catch { /* A private window keeps the choice for this page only. */ }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => { if (event.key === KEY) listener(); };
  window.addEventListener("storage", storage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", storage); };
}

const options: Record<PermissionMode, { label: string; detail: string; icon: typeof LightningIcon }> = {
  manual: { label: "Manual", detail: "Pede sua confirmação antes de cada ação que altera algo.", icon: ShieldCheckIcon },
  complete: { label: "Completo", detail: "Age direto, com todos os seus acessos, sem pedir confirmação.", icon: LightningIcon },
};

/** "Modo de permissão", beside the microphone: Manual asks before each action, Completo acts alone. */
export function PermissionModeControl({ disabled = false }: { disabled?: boolean }) {
  const mode = useSyncExternalStore(subscribe, readPermissionMode, () => DEFAULT_PERMISSION_MODE);
  const current = options[mode];
  const Icon = current.icon;
  return (
    <DropdownMenu modal={false}>
      <Hint label="Escolhe se o Lume pede confirmação antes de agir.">
        <DropdownMenuTrigger asChild>
          <button type="button" disabled={disabled} aria-label={`Modo de permissão: ${current.label}`}
            className="flex h-[30px] shrink-0 items-center gap-1 rounded-full px-2 text-[12.5px] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-subtle-foreground max-md:h-11 max-md:px-3">
            <Icon className="size-3.5" aria-hidden="true" />
            <span className="max-sm:sr-only">{current.label}</span>
            <CaretDownIcon className="size-3" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" side="top" aria-label="Modo de permissão" className="w-72">
        {permissionModes.map(value => {
          const option = options[value];
          const OptionIcon = option.icon;
          return (
            <DropdownMenuItem key={value} role="menuitemradio" aria-checked={mode === value} onSelect={() => writePermissionMode(value)} className="items-start py-2">
              <OptionIcon className="mt-0.5" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm">{option.label}</span>
                <span className="text-[12.5px] leading-snug text-muted-foreground">{option.detail}</span>
              </span>
              <CheckIcon className={cn("mt-0.5", mode === value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
