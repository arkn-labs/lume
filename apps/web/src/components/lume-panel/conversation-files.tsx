"use client";

import { useState, type ReactNode } from "react";
import { BrowserIcon, CircleNotchIcon, DotsThreeIcon, FilePdfIcon, FilesIcon, FileTextIcon, PaperclipIcon, WarningCircleIcon } from "@/components/ui/icons";
import { SaveForm } from "@/components/agent-artifacts-panel";
import { ChatMentionIcon } from "@/components/lume-panel/chat-mention-view";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { CHAT_MENTION_KIND_LABELS, mentionKey, type ChatMention } from "@/lib/chat-mention-contract";
import type { ConversationArtifacts } from "@/lib/conversation-artifacts";
import { queryErrorMessage, useWorkspaceQuery } from "@/lib/query/workspace-query";
import { cn } from "@/lib/utils";

const row = "flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 text-left text-[13.5px] outline-none transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:h-11";
// The "⋯" keeps its edge at rest, as every menu trigger does (DESIGN.md, "Controls").
const more = "grid size-7 shrink-0 place-items-center rounded-[6px] border border-control-edge bg-card text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-secondary aria-expanded:bg-secondary focus-visible:ring-2 focus-visible:ring-ring max-md:size-11";

type SaveSource = { kind: "document"; id: string; version: number; title: string; includeOfficeHeader: boolean; includeOfficeTemplate: boolean } | { kind: "attachment"; id: string; title: string };

function size(bytes: number) {
  return bytes >= 1_048_576 ? `${(bytes / 1_048_576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col border-t border-border pt-1.5 first:border-t-0 first:pt-0">
      <h3 className="px-2.5 pt-1.5 pb-1 text-[11.5px] font-normal text-subtle-foreground">{title}</h3>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

function Row({ icon, label, meta, onOpen, href, menu }: { icon: ReactNode; label: string; meta?: string; onOpen?: () => void; href?: string; menu?: ReactNode }) {
  const body = <>
    <span aria-hidden="true" className="shrink-0 text-muted-foreground [&_svg]:size-4">{icon}</span>
    <span className="min-w-0 flex-1 truncate">{label}</span>
    {meta && <span className="shrink-0 text-[12px] text-subtle-foreground">{meta}</span>}
  </>;
  return (
    <li className="flex min-w-0 items-center gap-0.5">
      {href ? <a href={href} target="_blank" rel="noreferrer" className={row}>{body}</a>
        : onOpen ? <button type="button" onClick={onOpen} className={row}>{body}</button>
        : <span className={cn(row, "hover:bg-transparent")}>{body}</span>}
      {menu}
    </li>
  );
}

/**
 * "Arquivos desta conversa": a quiet popover at the conversation's top right with what the Lume
 * created in it (documents and pages), the files the person sent and what the messages cited with @.
 * A document opens beside the conversation; a document or a file saves to the Cofre from its "⋯".
 */
export function ConversationFiles({ conversationId, revision, references, open, onOpenChange, onOpen }: {
  conversationId: string;
  /** Bumped when a turn ends, so what it created shows. */
  revision: number;
  references: readonly ChatMention[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpen: (href: string) => void;
}) {
  const files = useWorkspaceQuery<ConversationArtifacts>(["conversation-files", conversationId, revision], `/api/conversations/${encodeURIComponent(conversationId)}/artifacts`);
  const [saving, setSaving] = useState<SaveSource | null>(null);
  const [saved, setSaved] = useState<{ name: string; href: string; place: string } | null>(null);
  const documents = files.data?.documents ?? [];
  const attachments = files.data?.attachments ?? [];
  const count = documents.length + attachments.length + references.length;
  const label = count ? `Arquivos desta conversa: ${count}` : "Arquivos desta conversa";

  function open_(href: string) { onOpenChange(false); onOpen(href); }
  const saveMenu = (source: SaveSource) => (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={more} aria-label={`Mais opções de ${source.title}`}><DotsThreeIcon className="size-[18px]" aria-hidden="true" /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => { onOpenChange(false); setSaved(null); setSaving(source); }}>Salvar no Cofre</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return <>
    <Popover open={open} onOpenChange={onOpenChange}>
      <Hint label="O que a Justisia criou, os arquivos enviados e o que a conversa citou.">
        <PopoverTrigger asChild>
          <button type="button" aria-label={label}
            className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-[6px] border border-control-edge bg-card px-1.5 text-foreground outline-none transition-colors duration-150 ease-(--ease) hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-secondary-hover">
            <FilesIcon className="size-[15px]" aria-hidden="true" />
            {count > 0 && <span aria-hidden="true" className="font-mono text-[11.5px] tabular-nums">{count}</span>}
          </button>
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="end" sideOffset={6} aria-label="Arquivos desta conversa" className="max-h-[min(70dvh,520px)] w-[340px] gap-1.5 overflow-y-auto p-1.5">
        {saved && <p role="status" className="px-2.5 pt-1.5 text-[12.5px] text-muted-foreground">{saved.name} foi salvo em {saved.place}.</p>}
        {files.isPending && !files.data ? (
          <p role="status" className="flex items-center gap-2 px-2.5 py-2 text-[13px] text-muted-foreground"><CircleNotchIcon className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />Carregando os arquivos…</p>
        ) : files.error && !files.data ? (
          <p role="alert" className="flex flex-wrap items-center gap-2 px-2.5 py-2 text-[13px] text-destructive">
            <WarningCircleIcon className="size-4 shrink-0" aria-hidden="true" />{queryErrorMessage(files.error, "Não foi possível carregar os arquivos.")}
            <button type="button" onClick={() => void files.refetch()} className="text-foreground underline underline-offset-2">Tentar novamente</button>
          </p>
        ) : !count ? (
          <p className="px-2.5 py-2 text-[13px] text-muted-foreground">Nada criado, enviado ou citado nesta conversa ainda.</p>
        ) : null}
        {documents.length > 0 && (
          <Section title="Criados pela Justisia">
            {documents.map((item) => {
              const title = item.title || "Documento sem título";
              return <Row key={item.id} icon={item.kind === "page" ? <BrowserIcon /> : <FileTextIcon />} label={title} meta={`v${item.version}`}
                onOpen={() => open_(`/app/documents/${encodeURIComponent(item.id)}`)}
                menu={item.kind === "page" ? undefined : saveMenu({ kind: "document", id: item.id, version: item.version, title, includeOfficeHeader: item.includeOfficeHeader, includeOfficeTemplate: item.includeOfficeTemplate })} />;
            })}
          </Section>
        )}
        {attachments.length > 0 && (
          <Section title="Anexos">
            {attachments.map((item) => <Row key={item.id} icon={item.mediaType === "application/pdf" ? <FilePdfIcon /> : <PaperclipIcon />} label={item.name} meta={size(item.byteSize)}
              href={item.url} menu={saveMenu({ kind: "attachment", id: item.id, title: item.name })} />)}
          </Section>
        )}
        {references.length > 0 && (
          <Section title="Referências">
            {references.map((item) => <Row key={mentionKey(item)} icon={<ChatMentionIcon kind={item.kind} className="size-4" />} label={item.label}
              meta={CHAT_MENTION_KIND_LABELS[item.kind].toLowerCase()} onOpen={item.href ? () => open_(item.href!) : undefined} />)}
          </Section>
        )}
      </PopoverContent>
    </Popover>
    <Dialog open={saving !== null} onOpenChange={(next) => { if (!next) setSaving(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Salvar no Cofre</DialogTitle>
          <DialogDescription>{saving?.title}</DialogDescription>
        </DialogHeader>
        {saving && <SaveForm conversationId={conversationId}
          source={saving.kind === "document" ? { kind: "document", id: saving.id, version: saving.version } : { kind: "attachment", id: saving.id }}
          initialIncludeOfficeHeader={saving.kind === "document" ? saving.includeOfficeHeader : undefined}
          initialIncludeOfficeTemplate={saving.kind === "document" ? saving.includeOfficeTemplate : undefined}
          onSaved={(copy) => { setSaving(null); setSaved(copy); void files.refetch(); onOpenChange(true); }} onCancel={() => setSaving(null)} />}
      </DialogContent>
    </Dialog>
  </>;
}
