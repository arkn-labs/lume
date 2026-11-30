import { useEffect, useState } from 'react';
import type { ChatMention } from '@k5/contracts/chat-mention-contract';
import { ApiRequestError, apiJson } from './api';

/** Waits for a short pause in typing, so each letter does not become a request. */
const TYPING_PAUSE_MS = 150;
const SEARCH_FAILED = 'Não foi possível buscar itens para mencionar.';

type Search = { key: string; items: ChatMention[]; error: string };

/** What "@" can name: the office's clients, cases, files and the rest, searched on the server as on the web. */
export function useMentionSearch(open: boolean, query: string) {
  // Null until the first search settles, so the first empty query reads as loading.
  const [result, setResult] = useState<Search | null>(null);
  const key = open ? query.trim().toLocaleLowerCase('pt-BR') : '';

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const params = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      try {
        const body = await apiJson<{ items?: ChatMention[] }>(`/api/chat/mentions${params}`, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ key, items: Array.isArray(body.items) ? body.items : [], error: '' });
      } catch (cause) {
        if (!controller.signal.aborted) setResult({ key, items: [], error: cause instanceof ApiRequestError ? cause.message : SEARCH_FAILED });
      }
    }, query.trim() ? TYPING_PAUSE_MS : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, key]);

  const current = open && result?.key === key ? result : null;
  return { items: current?.items ?? [], error: current?.error ?? '', loading: open && !current };
}
