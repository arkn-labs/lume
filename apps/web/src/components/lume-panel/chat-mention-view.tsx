"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AtSign,
  BookOpen,
  Check,
  CheckSquare,
  FilePenLine,
  FileText,
  FolderKanban,
  User,
  Users,
  X,
} from "lucide-react";
import {
  CHAT_MENTION_KIND_LABELS,
  mentionKey,
  type ChatMention,
  type ChatMentionKind,
} from "@/lib/chat-mention-contract";

export function ChatMentionIcon({ kind, className = "size-3.5 shrink-0 text-muted-foreground" }: { kind: ChatMentionKind; className?: string }) {
  switch (kind) {
    case "artifact":
      return <FilePenLine className={className} aria-hidden="true" />;
    case "client":
      return <User className={className} aria-hidden="true" />;
    case "case":
      return <FolderKanban className={className} aria-hidden="true" />;
    case "associate":
      return <Users className={className} aria-hidden="true" />;
    case "file":
      return <FileText className={className} aria-hidden="true" />;
    case "page":
      return <BookOpen className={className} aria-hidden="true" />;
    case "task":
      return <CheckSquare className={className} aria-hidden="true" />;
  }
}

export function ChatMentionView({
  data,
  onRemove,
}: {
  data: ChatMention;
  onRemove?: () => void;
}) {
  if (!data?.id || !data?.label) return null;
  const kindLabel = CHAT_MENTION_KIND_LABELS[data.kind] ?? "Item";

  if (onRemove) {
    return (
      <div className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-sm bg-muted pl-2 pr-1 py-0.5 text-xs text-foreground">
        <ChatMentionIcon kind={data.kind} />
        <span className="max-w-44 truncate font-medium">@{data.label}</span>
        <span className="truncate text-[11px] text-muted-foreground">{kindLabel}</span>
        <button
          type="button"
          onClick={onRemove}
          className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:size-11"
          aria-label={`Remover menção ${data.label}`}
          title={`Remover menção ${data.label}`}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const content = (
    <>
      <ChatMentionIcon kind={data.kind} />
      <span className="max-w-48 truncate font-medium">@{data.label}</span>
      <span className="truncate text-[11px] text-muted-foreground">{kindLabel}</span>
    </>
  );

  if (data.href) {
    return (
      <Link
        href={data.href}
        className="mt-1.5 mr-1.5 inline-flex max-w-full items-center gap-1.5 rounded-sm bg-background/80 px-2 py-1 text-xs text-foreground transition-colors duration-150 ease-(--ease) hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Abrir menção ${data.label}`}
      >
        {content}
      </Link>
    );
  }

  return (
    <span className="mt-1.5 mr-1.5 inline-flex max-w-full items-center gap-1.5 rounded-sm bg-background/80 px-2 py-1 text-xs text-foreground">
      {content}
    </span>
  );
}

export function useMentionSearch({
  open,
  query,
  caseId,
}: {
  open: boolean;
  query: string;
  caseId?: string | null;
}) {
  const [state, setState] = useState<{
    key: string;
    items: ChatMention[];
    loading: boolean;
    error: string | null;
  }>({ key: "", items: [], loading: false, error: null });

  const requestKey = open ? `${caseId ?? ""}:${query.trim().toLocaleLowerCase("pt-BR")}` : "";

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        try {
          const params = new URLSearchParams();
          if (query.trim()) params.set("q", query.trim());
          if (caseId) params.set("caseId", caseId);
          const response = await fetch(`/api/chat/mentions?${params.toString()}`, {
            cache: "no-store",
            signal: controller.signal,
          });
          const body = (await response.json().catch(() => ({}))) as {
            items?: ChatMention[];
            error?: string;
          };
          if (controller.signal.aborted) return;
          if (!response.ok) {
            setState({
              key: requestKey,
              items: [],
              loading: false,
              error: body.error ?? "Não foi possível buscar itens para mencionar.",
            });
            return;
          }
          setState({
            key: requestKey,
            items: Array.isArray(body.items) ? body.items : [],
            loading: false,
            error: null,
          });
        } catch {
          if (controller.signal.aborted) return;
          setState({
            key: requestKey,
            items: [],
            loading: false,
            error: "Não foi possível buscar itens para mencionar.",
          });
        }
      },
      query.trim().length === 0 ? 0 : 80,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, caseId, requestKey]);

  const loading = open && state.key !== requestKey;
  return {
    items: open ? state.items : [],
    loading,
    error: open && state.key === requestKey ? state.error : null,
  };
}

export function MentionMenu({
  query,
  items,
  loading,
  error,
  activeIndex,
  selectedMentions,
  onHighlight,
  onSelect,
  onClose,
}: {
  query: string;
  items: ChatMention[];
  loading: boolean;
  error: string | null;
  activeIndex: number;
  selectedMentions: readonly ChatMention[];
  onHighlight: (index: number) => void;
  onSelect: (item: ChatMention) => void;
  onClose: () => void;
}) {
  const listboxId = useId();
  const selectedKeys = new Set(selectedMentions.map(mentionKey));

  return (
    <div
      className="absolute bottom-full left-0 right-0 z-30 mb-1.5 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground [box-shadow:var(--shadow-float)]"
      role="dialog"
      aria-label="Mencionar no contexto"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-medium text-foreground">
          <AtSign className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate">
            {query.trim() ? `Mencionar "${query.trim()}"` : "Mencionar no contexto do Lume"}
          </span>
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <span className="max-md:hidden">↑↓ navegar · Enter selecionar · Esc fechar</span>
          <button
            type="button"
            onClick={onClose}
            className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            aria-label="Fechar menções"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        id={listboxId}
        role="listbox"
        aria-label="Itens para mencionar no contexto"
        className="max-h-64 overflow-y-auto p-1"
      >
        {loading && items.length === 0 ? (
          <p className="px-2.5 py-3 text-xs text-muted-foreground" role="status">
            Buscando casos, clientes, documentos e associados…
          </p>
        ) : error ? (
          <p className="px-2.5 py-3 text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : items.length === 0 ? (
          <p className="px-2.5 py-3 text-xs text-muted-foreground">
            {query.trim()
              ? `Nenhum item encontrado para "@${query.trim()}".`
              : "Nenhum item disponível para mencionar neste espaço."}
          </p>
        ) : (
          items.map((item, index) => {
            const key = mentionKey(item);
            const active = index === activeIndex;
            const alreadySelected = selectedKeys.has(key);
            return (
              <button
                key={key}
                type="button"
                role="option"
                aria-selected={active}
                onMouseDown={(event) => {
                  // Prevent textarea blur so cursor and keyboard flow stay in the composer.
                  event.preventDefault();
                }}
                onMouseEnter={() => onHighlight(index)}
                onClick={() => onSelect(item)}
                className={`flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors duration-150 ease-(--ease) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11 ${
                  active ? "bg-accent text-foreground" : "text-foreground hover:bg-accent/60"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ChatMentionIcon kind={item.kind} />
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="max-w-44 truncate">
                    {item.detail ?? CHAT_MENTION_KIND_LABELS[item.kind]}
                  </span>
                  {alreadySelected ? (
                    <Check className="size-3.5 text-foreground" aria-label="Já incluído" />
                  ) : null}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
