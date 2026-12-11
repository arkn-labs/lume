"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CheckIcon, DotsThreeIcon, type AppIcon } from "@/components/ui/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LumeLogo } from "@/components/lume-logo";
import { CanvasLink } from "@/components/shell/canvas-link";
import { useReadByLume } from "@/components/lume/lume-reads";
import { cn } from "@/lib/utils";

/** What the top of a card draws: a page's first lines, a sheet of paper, a set of images or a folder. */
export type ItemPreview = { kind: "page"; lines: readonly string[] } | { kind: "paper" } | { kind: "images" } | { kind: "folder" };

/** Where the card leads: a route in the same tab, a canvas tab of its own, or the file's download. */
export type ItemAction = { kind: "route"; href: string } | { kind: "tab"; href: string; tab: string } | { kind: "file"; href: string };

/** The demo's sheet: lines of these widths in `border-strong`, on a card sheet over the sunken preview. */
const paperLines = ["w-[88%]", "w-full", "w-[72%]", "w-[94%]", "w-[60%]"];

function Preview({ title, preview }: { title: string; preview: ItemPreview }) {
  switch (preview.kind) {
    case "page":
      return (
        <span className="mx-auto flex w-[82%] flex-col gap-1 rounded-t-[4px] bg-card px-2.5 pt-2.5 text-[9.5px] leading-[1.4] text-muted-foreground">
          <span className="truncate text-[10.5px] font-medium text-foreground">{title}</span>
          {preview.lines.map((line, index) => <span key={index} className="truncate">{line}</span>)}
        </span>
      );
    case "paper":
      return (
        <span className="mx-auto flex w-[54%] flex-col gap-1.5 rounded-t-[4px] bg-card px-2.5 pt-2.5">
          {paperLines.map((width) => <span key={width} className={cn("h-[3px] rounded-full bg-border-strong/70", width)} />)}
        </span>
      );
    case "images":
      return (
        <span className="m-auto grid w-[78%] grid-cols-3 gap-1">
          {Array.from({ length: 6 }, (_, index) => <span key={index} className="h-7 rounded-[4px] bg-border-strong/60" />)}
        </span>
      );
    case "folder":
      return (
        <span className="mx-auto flex w-[72%] flex-col pt-1">
          <span className="h-2.5 w-[38%] rounded-t-[4px] bg-border-strong" />
          <span className="flex flex-1 flex-col gap-[7px] rounded-tr-[4px] bg-card px-3 pt-3.5">
            <span className="h-1 w-[52%] rounded-[2px] bg-border" />
            <span className="h-1 w-[34%] rounded-[2px] bg-border" />
          </span>
        </span>
      );
  }
}

/**
 * One item of a case, as the landing's demo draws a file: on a desktop a card (an 88px preview on the
 * sunken fill over the name and a quiet line), on a phone a row (a 36px tile beside them). The name is
 * the link and stretches over the whole item, so a menu can sit on top of it.
 */
export function ItemCard({ title, meta, alert = false, icon: Icon, preview, lume = false, action, menu }: {
  title: string;
  meta: ReactNode;
  /** The second line reports a failure. */
  alert?: boolean;
  icon: AppIcon;
  preview: ItemPreview;
  /** Made by the Lume, as the data records it: the "Lume" pill over the preview. */
  lume?: boolean;
  action: ItemAction;
  menu?: ReactNode;
}) {
  // A file the Lume read in this turn lights up, as in the landing's demo.
  const read = useReadByLume(action.kind === "file" ? null : action.href);
  const linkClass = "min-w-0 truncate text-[14.5px] outline-none after:absolute after:inset-0 md:text-[12.5px]";
  const link = action.kind === "tab" ? <CanvasLink href={action.href} tab={action.tab} data-card-action className={linkClass}>{title}</CanvasLink>
    : action.kind === "route" ? <Link href={action.href} data-card-action className={linkClass}>{title}</Link>
    : <a href={action.href} aria-label={`Baixar ${title}`} data-card-action className={linkClass}>{title}</a>;
  return (
    <div role="listitem" className={cn("group/card relative -mx-2 flex min-h-14 min-w-0 items-center gap-3 rounded-[10px] px-2 py-1.5 transition-colors duration-150 ease-(--ease) hover:bg-accent",
      "has-[[data-card-action]:focus-visible]:outline-2 has-[[data-card-action]:focus-visible]:outline-offset-2 has-[[data-card-action]:focus-visible]:outline-ring",
      "md:mx-0 md:min-h-0 md:flex-col md:items-stretch md:gap-0 md:overflow-hidden md:rounded-lg md:border md:border-border md:bg-card md:p-0 md:hover:border-border-strong md:hover:bg-card",
      read && "md:border-brand md:hover:border-brand")}>
      <span aria-hidden="true" className="relative hidden h-[88px] w-full items-end overflow-hidden bg-muted/70 pt-2.5 md:flex">
        <Preview title={title} preview={preview} />
        {read ? (
          <span className="absolute top-2 right-2 inline-flex h-6 items-center gap-1 rounded-full bg-card px-2 text-[11.5px] text-brand-ink shadow-(--shadow-float)">
            <CheckIcon className="size-3" aria-hidden="true" />Lido pela Justisia
          </span>
        ) : lume && (
          <span className="absolute top-2 right-2 inline-flex h-6 items-center gap-1 rounded-full bg-card px-2 text-[11.5px] text-brand-ink shadow-(--shadow-float)">
            <LumeLogo className="h-3" />Justisia
          </span>
        )}
      </span>
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[9px] bg-muted text-muted-foreground md:hidden"><Icon className="size-4" /></span>
      <span className={cn("flex min-w-0 flex-1 flex-col gap-px md:gap-0.5 md:px-3 md:py-2.5", menu && "max-md:pr-10")}>
        <span className="flex min-w-0 items-center gap-[7px]">
          <Icon aria-hidden="true" className="hidden size-3.5 shrink-0 text-muted-foreground md:block" />
          {link}
        </span>
        <span className={cn("flex min-w-0 items-center gap-1.5 text-[12.5px] md:text-[11.5px]", alert ? "text-destructive" : "text-muted-foreground")}>
          {lume && <LumeLogo className="h-3 text-foreground md:hidden" />}
          <span className="truncate">{meta}</span>
          {read && <span className="shrink-0 text-brand-ink md:sr-only">· Lido pela Justisia</span>}
        </span>
      </span>
      {menu && (
        <span className="absolute top-1/2 right-0 z-10 -translate-y-1/2 md:top-2 md:right-2 md:translate-y-0">
          {menu}
        </span>
      )}
    </div>
  );
}

/**
 * The "⋯" of an item, shown at rest (DESIGN.md, "Controls"): a 28px card-white square with the
 * control edge and the glyph in the text color (32px drawn inside a 44px target on a phone), over a
 * card's preview or at a row's end.
 */
export function ItemMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={label} className="group/more grid size-11 place-items-center rounded-[7px] outline-none focus-visible:outline-2 focus-visible:outline-ring md:size-7">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-[7px] border border-control-edge bg-card text-foreground transition-colors duration-150 ease-(--ease) group-hover/more:bg-secondary group-active/more:bg-secondary-hover group-aria-expanded/more:bg-secondary md:size-7">
            <DotsThreeIcon className="size-[18px]" />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The grid of items: 200px columns, 12px apart, as in the demo; one column of rows on a phone. */
export function ItemGrid({ label, children }: { label: string; children: ReactNode }) {
  return <div role="list" aria-label={label} className="flex flex-col md:grid md:grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] md:gap-3">{children}</div>;
}
