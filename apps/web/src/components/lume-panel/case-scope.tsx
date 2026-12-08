'use client';

import { FolderSimpleIcon } from '@/components/ui/icons';
import { useLumeState, useLumeWorkspace } from '@/components/lume/workspace-context';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCapabilityQuery } from '@/lib/query/workspace-query';

const NO_CASE = '__none';

/**
 * Shared "Caso ou pasta" selector used in both Início and the Justisia chat composer when working
 * at office scope, keeping the selected case synchronized in the workspace controller.
 */
export function CaseScopeControl({ disabled = false }: { disabled?: boolean }) {
  const { controller } = useLumeWorkspace();
  const { sources } = useLumeState();
  const cases = useCapabilityQuery('k5_vault_list_cases', {});
  const list = cases.data?.cases ?? [];

  function choose(value: string) {
    const picked = list.find((item) => item.id === value);
    controller.dispatch({
      type: 'sources',
      sources: { caseId: picked?.id ?? null, caseLabel: picked?.name, documentIds: [], researchReferenceIds: [] },
    });
  }

  return (
    <Select value={sources.caseId ?? NO_CASE} onValueChange={choose} disabled={disabled}>
      <SelectTrigger
        size="sm"
        aria-label="Caso ou pasta do pedido"
        className="h-[30px] max-w-[min(220px,100%)] gap-1 rounded-[6px] border-0 bg-transparent px-2 text-[12.5px] text-muted-foreground shadow-none hover:bg-accent hover:text-foreground data-[size=sm]:h-[30px] max-md:h-10 max-md:data-[size=sm]:h-10 [&>svg]:size-3"
      >
        <FolderSimpleIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <SelectValue placeholder="Caso ou pasta" />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        <SelectItem value={NO_CASE}>Caso ou pasta</SelectItem>
        {sources.caseId && !list.some((item) => item.id === sources.caseId) && (
          <SelectItem value={sources.caseId}>{sources.caseLabel ?? 'Caso selecionado'}</SelectItem>
        )}
        {list.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            {item.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
