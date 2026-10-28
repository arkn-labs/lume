'use client';

import Link from 'next/link';
import { MagnifyingGlassIcon, PlusIcon, ScalesIcon } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

/** The module's action: a jurisprudence or a trademark search. */
export function NewResearchMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline"><PlusIcon className="size-3.5" aria-hidden="true" />Nova pesquisa</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><Link href="/app/research?mode=jurisprudence"><ScalesIcon aria-hidden="true" />Jurisprudência</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link href="/app/research?mode=trademarks"><MagnifyingGlassIcon aria-hidden="true" />Marca</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
