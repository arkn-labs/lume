'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

type ChunkItem = {
  id: string;
  sourceLabel: string;
  content: string;
};

type VaultFileChunksProps = {
  documentId: string;
  initialOffset: number;
  pageSize?: number;
};

export function VaultFileChunks({ documentId, initialOffset, pageSize = 30 }: VaultFileChunksProps) {
  const [chunks, setChunks] = useState<ChunkItem[]>([]);
  const [offset, setOffset] = useState(initialOffset);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadMore() {
    if (loading || !hasMore) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/vault/documents/${encodeURIComponent(documentId)}/chunks?offset=${offset}&limit=${pageSize}`,
        { cache: 'no-store' },
      );
      const data = await response.json().catch(() => null) as { chunks?: ChunkItem[]; hasMore?: boolean; nextOffset?: number; error?: string } | null;
      if (!response.ok || !data) {
        setError(data?.error ?? 'Não foi possível carregar mais trechos.');
        return;
      }
      const next = Array.isArray(data.chunks) ? data.chunks : [];
      setChunks(prev => {
        const seen = new Set(prev.map(item => item.id));
        return [...prev, ...next.filter(item => !seen.has(item.id))];
      });
      setOffset(typeof data.nextOffset === 'number' ? data.nextOffset : offset + next.length);
      setHasMore(Boolean(data.hasMore));
    } catch {
      setError('Não foi possível carregar mais trechos.');
    } finally {
      setLoading(false);
    }
  }

  return <>
    {chunks.map(chunk => (
      <div key={chunk.id}>
        <p className="mb-2 text-xs text-muted-foreground">{chunk.sourceLabel}</p>
        <p className="font-serif whitespace-pre-wrap text-sm leading-7 [overflow-wrap:anywhere]">{chunk.content}</p>
      </div>
    ))}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {hasMore && (
      <Button type="button" variant="outline" className="justify-self-start" disabled={loading} onClick={loadMore}>
        {loading ? 'Carregando trechos…' : 'Carregar mais trechos'}
      </Button>
    )}
  </>;
}
