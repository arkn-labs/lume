'use client';

import { useQuery } from '@tanstack/react-query';
import { WORKSPACE_KEY } from '@/lib/query/workspace-query';
import { Button } from '@/components/ui/button';
import { fetchVaultDocumentPage } from '@/lib/vault-document-page';
import type { VaultDocument } from '@/lib/vault';


/** Every Cofre file matching `query`, read page by page through the workspace cache. */
export function useVaultDocumentOptions(query: string | null, revision?: string) {
  const result = useQuery({
    queryKey: [...WORKSPACE_KEY, 'vault-document-options', query, revision ?? null],
    enabled: query !== null,
    queryFn: async ({ signal }) => {
      const documents = new Map<string, VaultDocument>();
      let total = 0;
      for (let offset = 0; ; ) {
        const page = await fetchVaultDocumentPage(query!, offset, signal);
        if (!page.documents.length && offset < page.total) throw new Error('Não foi possível carregar os arquivos.');
        for (const document of page.documents) documents.set(document.id, document);
        total = page.total; offset += page.documents.length;
        if (offset >= page.total) break;
      }
      return { documents: [...documents.values()], total };
    },
  });
  const error = result.error ? (result.error instanceof Error && !(result.error instanceof TypeError) ? result.error.message : 'Confira sua conexão e tente novamente.') : '';
  return { documents: result.data?.documents ?? [], loading: query !== null && result.isFetching && !result.data, error,
    hasMore: false, loadMore: () => result.refetch() };
}

export function VaultDocumentOptionsMore({ loading, error, hasMore, loadMore }: Omit<ReturnType<typeof useVaultDocumentOptions>, 'documents'>) {
  return <div className="grid justify-items-start gap-2">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading ? <p role="status" className="text-sm text-muted-foreground">Carregando arquivos…</p>
      : (error || hasMore) && <Button type="button" variant="outline" className="min-h-11" onClick={() => void loadMore()}>{error ? 'Tentar carregar arquivos novamente' : 'Carregar mais arquivos'}</Button>}
  </div>;
}
