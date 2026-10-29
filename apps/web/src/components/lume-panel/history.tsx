"use client";

import { PencilSimpleIcon, TrashIcon } from "@/components/ui/icons";
import { formatConversationTime } from "@/lib/conversation-time";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { RenameField, useInlineRename } from "./rename-field";

export type Conversation = { id: string; title: string; updatedAt: string };

const rowAction = "grid size-8 place-items-center rounded-full text-muted-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11";

/**
 * The person's conversations, newest first. Choosing one opens it; the pencil renames it in place and
 * the bin deletes it.
 */
export function ConversationList({ conversations, selectedId, loading, onSelect, onDelete, onRename, className }: {
  conversations: Conversation[];
  selectedId: string | null;
  loading?: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, title: string) => void;
  className?: string;
}) {
  const rename = useInlineRename(onRename);
  if (loading && !conversations.length) {
    return <div className={cn("grid gap-1 p-2", className)} aria-hidden="true">
      {[0, 1, 2].map((key) => <Skeleton key={key} className="h-12 w-full rounded-md" />)}
    </div>;
  }
  if (!conversations.length) return <p className={cn("px-2 py-6 text-sm text-muted-foreground", className)}>Seu histórico aparecerá aqui.</p>;
  return (
    <ul className={cn("flex flex-col gap-0.5", className)}>
      {conversations.map((conversation) => {
        const title = conversation.title || "Nova conversa";
        const current = selectedId === conversation.id;
        if (rename.editing === conversation.id) return (
          <li key={conversation.id} className="flex min-h-11 items-center max-md:min-h-12">
            <RenameField title={title} className="h-11 text-sm max-md:h-12" onDone={(next, refocus) => rename.finish(conversation.id, title, next, refocus)} />
          </li>
        );
        return (
          <li key={conversation.id} className="group/row relative">
            <button type="button" ref={rename.rowRef(conversation.id)} onClick={() => onSelect(conversation.id)} aria-current={current ? "true" : undefined}
              className={cn("flex min-h-11 w-full items-center gap-3 rounded-md py-2 pr-20 pl-2.5 text-left outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-12 max-md:pr-24",
                current && "bg-selected hover:bg-selected")}>
              <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
              {/* Relative labels can cross a minute boundary while the HTML is in transit. */}
              <span suppressHydrationWarning className="shrink-0 font-mono text-[12.5px] text-muted-foreground">{formatConversationTime(conversation.updatedAt)}</span>
            </button>
            {/* Shown on hover or focus on a computer, always on a phone. */}
            <span className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center opacity-0 transition-opacity duration-150 ease-(--ease) group-focus-within/row:opacity-100 group-hover/row:opacity-100 max-md:opacity-100">
              <button type="button" onClick={() => rename.start(conversation.id)} aria-label={`Renomear ${title}`} className={rowAction}>
                <PencilSimpleIcon className="size-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => onDelete(conversation.id)} aria-label={`Excluir ${title}`} className={rowAction}>
                <TrashIcon className="size-4" aria-hidden="true" />
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
