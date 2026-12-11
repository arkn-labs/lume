"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { AppIcon } from "@/components/ui/icons";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { StatusText } from "@/components/canvas/canvas-controls";
import { useReadByLume } from "@/components/lume/lume-reads";
import type { FileKind } from "@/components/inicio/drive-recents";
import { cn } from "@/lib/utils";
import type { VaultDocument } from "@/lib/vault";
import { portalReady, usePortalSend } from "@/components/client-portal/case-portal";
import { FileThumbnail, FileTypeTile } from "./file-thumbnail";
import { ItemMenu } from "./item-card";
import { dayMonth } from "./labels";

type ItemProps = {
  /** A folder's glyph, in `muted-foreground`. */
  icon?: AppIcon;
  /** A file's type: the row leads with its colored type tile instead of a glyph. */
  kind?: "lume" | FileKind;
  title: string;
  href: string;
  /** The muted second line: "Só você vê", "1,2 MB", "3 arquivos". */
  detail: ReactNode;
  /** When it last changed, shown as "dd/mm" at the end of a row. */
  at?: string;
  /** The second line reports a failure. */
  alert?: boolean;
  menu?: ReactNode;
};

const stretched = "min-w-0 truncate outline-none after:absolute after:inset-0";
const focusRing = "has-[[data-item-link]:focus-visible]:outline-2 has-[[data-item-link]:focus-visible]:outline-offset-2 has-[[data-item-link]:focus-visible]:outline-ring";

/** The item's one line: "Lido pelo Lume" while that holds, otherwise its own detail. */
function ItemLine({ read, detail }: { read: boolean; detail: ReactNode }) {
  return read ? <StatusText tone="lume" className="truncate">Lido pela Justisia</StatusText> : <span className="truncate">{detail}</span>;
}

/** One row of a case's Drive: a folder's glyph or a file's type tile, name over a muted line, the date at the end, the "•••" after it. No dividers. */
export function DriveRow({ icon: Icon, kind, title, href, detail, at, alert = false, menu }: ItemProps) {
  const read = useReadByLume(href);
  return (
    <div role="listitem" className={cn("relative -mx-3 flex min-h-14 min-w-0 items-center gap-3 rounded-xl border border-transparent px-3 py-1.5 transition-colors duration-150 ease-(--ease) hover:border-border hover:bg-pane", focusRing)}>
      {/* A folder's glyph sits in the tile's 32px, so names line up with the files' under it. */}
      {kind ? <FileTypeTile kind={kind} /> : Icon && <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center"><Icon className="size-4 text-muted-foreground" /></span>}
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <Link href={href} prefetch={false} data-item-link className={cn(stretched, "text-sm font-medium max-md:text-[14.5px]")}>{title}</Link>
        <span className={cn("flex min-w-0 text-[13px]", alert ? "font-medium text-destructive" : "text-muted-foreground")}>
          <ItemLine read={read} detail={detail} />
        </span>
      </span>
      {at && <time dateTime={at} suppressHydrationWarning className="shrink-0 text-[13px] tabular-nums text-muted-foreground">{dayMonth(at)}</time>}
      {menu ? <span className="relative z-10 -mr-2 shrink-0">{menu}</span> : <span aria-hidden="true" className="w-9 shrink-0 max-md:hidden" />}
    </div>
  );
}

/** A small Drive card: the 4:5 thumbnail on `muted`, no border, the name and one meta line under it. */
export function DriveCard({ kind, title, href, detail, alert = false, menu }: Omit<ItemProps, "icon" | "at"> & { kind: "lume" | FileKind }) {
  const read = useReadByLume(href);
  return (
    <div role="listitem" className={cn("group/card relative flex min-w-0 flex-col gap-2 rounded-xl", focusRing)}>
      <span className={cn("overflow-hidden rounded-xl border border-border bg-pane transition-colors duration-150 ease-(--ease) group-hover/card:border-border-strong", read && "border-brand ring-1 ring-brand")}><FileThumbnail kind={kind} title={title} /></span>
      <span className="flex min-w-0 flex-col gap-0.5 px-0.5">
        <Link href={href} prefetch={false} data-item-link className={cn(stretched, "text-[13px] font-medium")}>{title}</Link>
        <span className={cn("flex min-w-0 text-[12.5px]", alert ? "font-medium text-destructive" : "text-muted-foreground")}><ItemLine read={read} detail={detail} /></span>
      </span>
      {menu && <span className="absolute top-1 right-1 z-10 md:top-2 md:right-2">{menu}</span>}
    </div>
  );
}

/** The cards of a case's Drive: as many columns of at least 132px as fit, six on a wide canvas. */
export function DriveCardGrid({ label, children }: { label: string; children: ReactNode }) {
  return <div role="list" aria-label={label} className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(132px,1fr))]">{children}</div>;
}

/** A Cofre file's "•••": Baixar, the portal for a case PDF, Reenviar while it has not been read, and Excluir after a confirmation. */
export function FileMenu({ document, onRetry, onDelete }: { document: VaultDocument; onRetry: () => void; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const portal = usePortalSend();
  const retryable = document.status === "failed" || document.status === "queued";
  return (
    <>
      <ItemMenu label={`Mais opções de ${document.name}`}>
        <DropdownMenuItem asChild><a href={`/api/vault/documents/${document.id}/download`}>Baixar</a></DropdownMenuItem>
        {portalReady(document) && <>
          <DropdownMenuItem onSelect={() => void portal.start(document, false)}>Enviar ao portal</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void portal.start(document, true)}>Pedir assinatura</DropdownMenuItem>
        </>}
        {retryable && <DropdownMenuItem onSelect={onRetry}>Reenviar</DropdownMenuItem>}
        <DropdownMenuItem variant="destructive" onSelect={() => setConfirming(true)}>Excluir</DropdownMenuItem>
      </ItemMenu>
      {portal.dialog}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {document.name}?</AlertDialogTitle>
            <AlertDialogDescription>Exclui o arquivo e as versões anteriores. Não dá para desfazer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onDelete}>Excluir arquivo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
