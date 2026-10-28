'use client';

import { BugIcon, DownloadSimpleIcon, SignOutIcon, UserCircleIcon } from '@/components/ui/icons';
import { useRef, useState } from 'react';
import { Avatar } from '@/components/profile/avatar';
import { InstallHelp, useInstallApp } from '@/components/pwa-provider';
import { Hint } from '@/components/ui/tooltip';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { profileNavigation } from '@/lib/navigation';
import { useShell } from './shell-context';

export type Person = { name: string; avatarUrl: string | null };

/** The avatar at the end of the strip: the person's page, feedback, installing the app and leaving. */
export function AccountMenu({ person, officeName, pending, onFeedback, onLogout }: {
  person: Person; officeName: string; pending: boolean; onFeedback(opener: HTMLElement): void; onLogout(): void;
}) {
  const shell = useShell();
  const { installed, install } = useInstallApp();
  const [help, setHelp] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <Hint label="Seu perfil, feedback, instalação do app e sair." side="bottom" align="end">
          <DropdownMenuTrigger asChild>
            <button ref={trigger} type="button" aria-label={`Conta de ${person.name}`}
              className="ml-1 grid size-8 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
              <Avatar name={person.name} src={person.avatarUrl} className="size-8 text-xs font-medium" />
            </button>
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent align="end" sideOffset={10} className="w-64">
          <div className="flex items-center gap-2.5 px-3 py-2">
            <Avatar name={person.name} src={person.avatarUrl} className="size-8 text-[11px] font-medium" />
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-medium">{person.name}</p>
              <p className="truncate text-xs text-muted-foreground">{officeName}</p>
            </div>
          </div>
          <span aria-hidden="true" className="mx-1 my-1 block h-px bg-border" />
          <DropdownMenuItem onSelect={() => shell?.open(profileNavigation.href, profileNavigation.label)}><UserCircleIcon aria-hidden="true" />{profileNavigation.label}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onFeedback(trigger.current!)}><BugIcon aria-hidden="true" />Enviar feedback</DropdownMenuItem>
          {!installed && <DropdownMenuItem onSelect={() => { void install().then(setHelp); }}><DownloadSimpleIcon aria-hidden="true" />Instalar o Lume</DropdownMenuItem>}
          <span aria-hidden="true" className="mx-1 my-1 block h-px bg-border" />
          <Hint label="Encerra a sessão em todos os dispositivos." side="left">
            <DropdownMenuItem disabled={pending} onSelect={onLogout}><SignOutIcon aria-hidden="true" />{pending ? 'Saindo…' : 'Sair'}</DropdownMenuItem>
          </Hint>
        </DropdownMenuContent>
      </DropdownMenu>
      <InstallHelp open={help} onOpenChange={setHelp} onCloseFocus={() => trigger.current?.focus()} />
    </>
  );
}
