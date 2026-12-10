"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { CaretRightIcon, CircleNotchIcon, FilePlusIcon, FileTextIcon, FolderPlusIcon, FolderSimpleIcon, FolderUserIcon, ArrowSquareInIcon, MagnifyingGlassIcon, PlusIcon, UploadSimpleIcon, BriefcaseIcon, WarningCircleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Field, StatusText } from "@/components/canvas/canvas-controls";
import { CanvasPage, viewTitle } from "@/components/canvas/canvas-page";
import { ViewToggle, useViewPreference } from "@/components/ui/view-toggle";
import { sectionTab, sectionTabRow } from "@/components/section-tabs";
import { useRouter } from "@/components/lume/canvas-navigation";
import { useAskSig } from "@/components/lume/conversation-bridge";
import { CaseDialog, CaseDialogFooter } from "@/components/casos/case-dialog";
import { CaseFormDialog } from "@/components/casos/case-form-dialog";
import { DriveCard, DriveRow } from "@/components/casos/drive-items";
import { FILE_ICONS } from "@/components/casos/file-thumbnail";
import { ItemMenu } from "@/components/casos/item-card";
import { DrivePanel } from "@/components/google/drive-panel";
import { useNewDocument } from "@/components/document/new-document";
import { useNow } from "@/components/inicio/use-minute";
import { useUploadPicker } from "@/components/vault-files";
import { localDate } from "@/lib/calendar-days";
import { CapabilityRequestError, WORKSPACE_KEY, invalidateWorkspaceAreas, invalidateWorkspaceData, queryErrorMessage, useWorkspaceQuery } from "@/lib/query/workspace-query";
import { caseHref, driveTabs, type DriveFolderEntry, type DriveItem, type DriveListing, type DriveTab } from "@/lib/drive";
import { cn } from "@/lib/utils";
import {
  DRIVE_PATH, canMoveItem, casesByName, casesByUrgency, driveApiHref, driveItemKind, driveLocation, driveScreenHref, driveTabLabels, emptyMessage, filterListing, folderStatus, itemCardMeta, itemRowDetail, itemTone, mergeDrivePages,
} from "./drive-model";

type Movable = DriveItem & { kind: "file" | "lume-document" };

/** A Drive write: `null` when it worked, the API's pt-BR message when it did not. */
async function driveWrite(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<string | null> {
  try {
    const response = await fetch(url, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    if (response.ok) return null;
    const result = await response.json().catch(() => null) as { error?: string } | null;
    return result?.error ?? "Não foi possível concluir. Tente novamente.";
  } catch {
    return "Não foi possível conectar. Confira sua conexão.";
  }
}

const moveItem = (item: { kind: "file" | "lume-document"; id: string }, folderId: string | null) =>
  driveWrite("/api/drive/items/move", "POST", { kind: item.kind, id: item.id, folderId });

/** One page of `GET /api/drive`, failing with the API's pt-BR message. */
async function readDrivePage(url: string, signal: AbortSignal): Promise<DriveListing> {
  const response = await fetch(url, { cache: "no-store", signal });
  const body = await response.json().catch(() => null) as (DriveListing & { error?: string; code?: string }) | null;
  if (!response.ok || !body) throw new CapabilityRequestError(body?.error ?? "Não foi possível carregar.", body?.code ?? String(response.status));
  return body;
}

const crumbLink = "max-w-48 truncate rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Cofre (`/app/vault`, module id `drive`): the lawyer's own space. Meu Drive holds the office's folders, its Library
 * files and the person's Lume documents, with the cases as folders at its root; Casos, Compartilhados
 * comigo and Recentes are views of the same things. The tab and the open folder live in the address.
 */
/** The tab or folder a plain click on a link of this screen opens, or null for any other link or click. */
function driveLinkTarget(event: globalThis.MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
  if (!link || link.target) return null;
  const url = new URL(link.href, window.location.origin);
  if (url.origin !== window.location.origin || url.pathname !== DRIVE_PATH) return null;
  return driveLocation(url.searchParams.get("tab"), url.searchParams.get("folderId"));
}

export function DriveScreen({ tab: routeTab, folderId: routeFolderId, initialImport = false }: { tab: DriveTab; folderId: string | null; initialImport?: boolean }) {
  const router = useRouter();
  const askSig = useAskSig();
  // A tab or folder shows as soon as it is clicked: its listing comes from the cache or loads right
  // away, while the canvas navigation brings the address and the server's page along behind it.
  const [location, setLocation] = useState({ tab: routeTab, folderId: routeFolderId });
  const [route, setRoute] = useState(`${routeTab}:${routeFolderId ?? ""}`);
  if (route !== `${routeTab}:${routeFolderId ?? ""}`) { setRoute(`${routeTab}:${routeFolderId ?? ""}`); setLocation({ tab: routeTab, folderId: routeFolderId }); }
  const { tab, folderId } = location;
  const now = useNow();
  const [view, setView] = useViewPreference("drive", "grid");
  const [query, setQuery] = useState("");
  const [failure, setFailure] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [creatingCase, setCreatingCase] = useState(false);
  const [importing, setImporting] = useState(initialImport);
  const [renaming, setRenaming] = useState<DriveFolderEntry | null>(null);
  const [removing, setRemoving] = useState<DriveFolderEntry | null>(null);
  const [moving, setMoving] = useState<Movable | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  // A new place (another tab or folder) starts with a clear search and no old message.
  const [place, setPlace] = useState(`${tab}:${folderId ?? ""}`);
  if (place !== `${tab}:${folderId ?? ""}`) { setPlace(`${tab}:${folderId ?? ""}`); setQuery(""); setFailure(""); }

  // The items come in pages ("Carregar mais"); the folders and the trail come with the first one.
  // Every page sits under one key per place, so a write's invalidation reads them all again.
  const listingQuery = (at: { tab: DriveTab; folderId: string | null }) => ({
    queryKey: [...WORKSPACE_KEY, "drive-pages", at.tab, at.folderId ?? ""] as const,
    queryFn: ({ pageParam, signal }: { pageParam: string | null; signal: AbortSignal }) => readDrivePage(driveApiHref(at.tab, at.folderId, pageParam), signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last: DriveListing) => last.nextCursor ?? undefined,
  });
  const listing = useInfiniteQuery(listingQuery(location));
  // A link to another tab or folder shows on click. The shell's link interception stops the click on
  // its way down, so the screen hears it first, on the window, and lets the canvas navigation go on.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const follow = (event: globalThis.MouseEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Node) || !rootRef.current?.contains(event.target)) return;
      const target = driveLinkTarget(event);
      if (target) setLocation(target);
    };
    window.addEventListener("click", follow, { capture: true });
    return () => window.removeEventListener("click", follow, { capture: true });
  }, []);
  /** A tab or folder's first page is read ahead on hover or focus. */
  const readAhead = (event: { target: EventTarget }) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
    const url = link && new URL(link.href, window.location.origin);
    if (!url || url.pathname !== DRIVE_PATH) return;
    void queryClient.prefetchInfiniteQuery(listingQuery(driveLocation(url.searchParams.get("tab"), url.searchParams.get("folderId"))));
  };
  const data = listing.data ? mergeDrivePages(listing.data.pages) : undefined;
  const shown = data ? filterListing(data, query) : { folders: [], items: [] };
  const today = now ? localDate(now) : null;
  const allCases = shown.folders.filter((folder) => folder.kind === "case");
  const cases = tab === "meu-drive" ? casesByUrgency(allCases) : tab === "casos" ? casesByName(allCases) : allCases;
  const folders = shown.folders.filter((folder) => folder.kind !== "case");
  const loadingMore = listing.isFetchingNextPage;
  const moreFailed = listing.isFetchNextPageError && !loadingMore;

  // Leaving a place keeps only its first page, so coming back starts again from the newest.
  useEffect(() => () => {
    queryClient.setQueryData<InfiniteData<DriveListing, string | null>>([...WORKSPACE_KEY, "drive-pages", tab, folderId ?? ""],
      (old) => old && old.pages.length > 1 ? { pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) } : old);
  }, [queryClient, tab, folderId]);

  // After "Carregar mais", the focus goes to the first new item on screen, so the keyboard and a
  // screen reader carry on from there; with none shown (the search hides them), it stays on the button.
  const focusFrom = useRef<number | null>(null);
  const itemCount = data?.items.length ?? 0;
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || loadingMore) return;
    focusFrom.current = null;
    const fresh = new Set(data?.items.slice(from).map((item) => item.href));
    const target = shown.items.find((item) => fresh.has(item.href));
    if (!target) return;
    const links = listRef.current?.querySelectorAll<HTMLAnchorElement>("a[data-item-link]") ?? [];
    Array.from(links).find((link) => link.getAttribute("href") === target.href)?.focus();
  }, [itemCount, loadingMore]); // eslint-disable-line react-hooks/exhaustive-deps

  function loadMore() {
    if (loadingMore || !listing.hasNextPage) return;
    focusFrom.current = itemCount;
    void listing.fetchNextPage();
  }
  const hasFolders = tab === "meu-drive" || tab === "arquivos";
  const here = hasFolders ? folderId : null;

  // New things land in Meu Drive: from Casos or Compartilhados the screen follows them there.
  function followToMeuDrive() {
    if (tab === "casos" || tab === "compartilhados") router.push(driveScreenHref("meu-drive"));
  }
  const upload = useUploadPicker({
    scope: "library",
    onError: setFailure,
    onUploaded: (document) => {
      // A file goes up to the Library (the root of Meu Drive), then into the open folder.
      if (here) void moveItem({ kind: "file", id: document.id }, here).then((error) => { if (error) setFailure(error); });
      followToMeuDrive();
    },
  });

  const newDocument = useNewDocument({ folderId: here, onError: setFailure });

  async function createFolder(name: string) {
    const error = await driveWrite("/api/drive/folders", "POST", { name, parentId: here });
    if (!error) followToMeuDrive();
    return error;
  }

  async function removeFolder(folder: DriveFolderEntry) {
    setFailure("");
    const error = await driveWrite(`/api/drive/folders/${encodeURIComponent(folder.id)}`, "DELETE");
    if (error) setFailure(error);
  }

  const folderMenu = (folder: DriveFolderEntry) => folder.kind !== "drive-folder" ? undefined : (
    <ItemMenu label={`Mais opções da pasta ${folder.name}`}>
      <DropdownMenuItem asChild><Link href={folder.href} prefetch={false}>Abrir</Link></DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setRenaming(folder)}>Renomear</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(folder)}>Excluir pasta</DropdownMenuItem>
    </ItemMenu>
  );
  const itemMenu = (item: DriveItem) => (
    <ItemMenu label={`Mais opções de ${item.title}`}>
      <DropdownMenuItem asChild><Link href={item.href} prefetch={false}>Abrir</Link></DropdownMenuItem>
      {canMoveItem(item, tab) && <DropdownMenuItem onSelect={() => setMoving(item)}>Mover para…</DropdownMenuItem>}
    </ItemMenu>
  );
  const folderIcon = (folder: DriveFolderEntry) => folder.kind === "case" ? FolderUserIcon : FolderSimpleIcon;
  const itemIcon = (item: DriveItem) => { const kind = driveItemKind(item); return kind === "lume" ? FileTextIcon : FILE_ICONS[kind]; };

  const searchField = (
    <label className="flex h-11 items-center gap-2 rounded-md border border-border-strong px-2.5 text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring max-sm:w-full md:h-[34px] sm:w-52">
      <MagnifyingGlassIcon aria-hidden="true" className="size-3.5 shrink-0" />
      <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Procurar aqui" aria-label={`Procurar em ${driveTabLabels[tab]}`}
        onKeyDown={(event) => { if (event.key === "Escape") setQuery(""); }}
        className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground md:text-[13.5px]" />
    </label>
  );

  let content: ReactNode;
  if (!data && listing.error) {
    content = (
      <div className="flex flex-col items-start gap-4 py-4">
        <p role="alert" className="flex items-start gap-2 text-[13.5px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{queryErrorMessage(listing.error, "Não foi possível abrir o Cofre.")}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void listing.refetch()}>Tentar novamente</Button>
          {folderId && <Button variant="ghost" asChild><Link href={driveScreenHref(tab === "arquivos" ? "arquivos" : "meu-drive")}>{tab === "arquivos" ? "Voltar para Arquivos" : "Voltar ao Cofre"}</Link></Button>}
        </div>
      </div>
    );
  } else if (!data) {
    content = <DriveLoading view={view} />;
  } else if (!data.folders.length && !data.items.length) {
    if (tab === "casos") {
      content = (
        <section aria-label="Começar com casos" className="rounded-2xl border border-dashed border-border-strong bg-pane/70 px-6 py-8 text-center">
          <BriefcaseIcon aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-3 text-[15px] font-medium text-foreground">Nenhum caso criado ainda</p>
          <p className="mx-auto mt-1 max-w-[46ch] text-[13.5px] text-muted-foreground">Crie seu primeiro caso para organizar pastas, enviar arquivos do processo e trabalhar com a Justisia.</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" onClick={() => { setFailure(""); setCreatingCase(true); }}>Novo caso</Button>
          </div>
        </section>
      );
    } else if (tab === "meu-drive" && !folderId) {
      content = (
        <div className="flex flex-col gap-6">
          <section aria-label="Começar no Cofre" className="rounded-2xl border border-dashed border-border-strong bg-pane/70 px-6 py-8 text-center">
            <UploadSimpleIcon aria-hidden="true" className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-3 text-[15px] font-medium text-foreground">Comece trazendo um processo ou arquivo</p>
            <p className="mx-auto mt-1 max-w-[46ch] text-[13.5px] text-muted-foreground">Crie um caso ou envie arquivos para o Cofre. A Justisia lê o que estiver aqui quando você pedir.</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button type="button" onClick={() => { setFailure(""); setCreatingCase(true); }}>Novo caso</Button>
              <Button type="button" variant="outline" disabled={upload.busy} onClick={() => upload.open()}>Enviar arquivos</Button>
            </div>
          </section>
          <div className="border-t border-border">
            {[
              { label: "Novo documento", icon: FilePlusIcon, onClick: () => { void newDocument.create(); } },
              { label: "Importar do Google Drive", icon: ArrowSquareInIcon, onClick: () => setImporting(true) },
              { label: "Criar pasta", icon: FolderPlusIcon, onClick: () => { setFailure(""); setCreatingFolder(true); } },
              { label: "Pedir à Justisia para ler um PDF", icon: FileTextIcon, onClick: () => { void askSig("Leia um PDF do Cofre e me conte o que importa."); } },
            ].map((row) => (
              <button key={row.label} type="button" onClick={row.onClick}
                className="flex min-h-11 w-full items-center gap-3 border-b border-border px-2 py-2 text-left text-[13.5px] transition-colors duration-150 ease-(--ease) hover:bg-pane focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring">
                <row.icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </div>
      );
    } else {
      content = <p className="py-6 text-[13.5px] text-muted-foreground">{emptyMessage(tab, folderId)}</p>;
    }
  } else if (!shown.folders.length && !shown.items.length) {
    content = (
      <p className="py-6 text-[13.5px] text-muted-foreground">
        {listing.hasNextPage ? "Nada com esse nome entre os arquivos carregados." : "Nada com esse nome aqui."}{" "}
        <button type="button" className="rounded-sm text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => { setQuery(""); searchRef.current?.focus(); }}>Limpar busca</button>
      </p>
    );
  } else if (view === "list") {
    content = (
      <div role="list" aria-label={driveTabLabels[tab]}>
        {[...cases, ...folders].map((folder) => { const status = folderStatus(folder, today); return <DriveRow key={`${folder.kind}:${folder.id}`} icon={folderIcon(folder)} title={folder.name} href={folder.href}
          detail={<StatusText tone={status.tone}>{status.text}</StatusText>} at={folder.updatedAt} menu={folderMenu(folder)} />; })}
        {shown.items.map((item) => <DriveRow key={`${item.kind}:${item.id}`} icon={itemIcon(item)} title={item.title} href={item.href}
          detail={<StatusText tone={itemTone(item)}>{itemRowDetail(item, tab)}</StatusText>} at={item.updatedAt} menu={itemMenu(item)} />)}
      </div>
    );
  } else {
    const section = "flex flex-col gap-4";
    const heading = "font-heading text-[20px] tracking-[-0.015em]";
    const tiles = (entries: DriveFolderEntry[], label: string, columns: string) => (
      <section aria-label={label} className={section}>
        <h2 className={heading}>{label}</h2>
        <div role="list" aria-label={label} className={cn("grid grid-cols-1 gap-3", columns)}>
          {entries.map((folder) => <FolderTile key={`${folder.kind}:${folder.id}`} icon={folderIcon(folder)} folder={folder} today={today} menu={folderMenu(folder)} />)}
        </div>
      </section>
    );
    content = (
      <div className="flex flex-col gap-10">
        {cases.length > 0 && tiles(cases, "Casos", "@xl:grid-cols-2")}
        {folders.length > 0 && (
          <section aria-label="Pastas" className={section}>
            <h2 className={heading}>Pastas</h2>
            <div role="list" aria-label="Pastas" className="border-t border-border">
              {folders.map((folder) => <FolderRow key={`${folder.kind}:${folder.id}`} folder={folder} today={today} menu={folderMenu(folder)} />)}
            </div>
          </section>
        )}
        {shown.items.length > 0 && <section aria-label="Arquivos" className={section}>
          <h2 className={heading}>Arquivos</h2>
          <div role="list" aria-label="Arquivos" className="grid grid-cols-2 gap-x-3.5 gap-y-6 @xl:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-6">
            {shown.items.map((item) => <DriveCard key={`${item.kind}:${item.id}`} kind={driveItemKind(item)} title={item.title} href={item.href}
              detail={<StatusText tone={itemTone(item)}>{itemCardMeta(item, now, tab)}</StatusText>} menu={itemMenu(item)} />)}
          </div>
        </section>}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="@container flex min-h-0 flex-1 flex-col" onPointerOverCapture={readAhead} onFocusCapture={readAhead}>
      <CanvasPage width="wide" className="md:gap-5 md:pt-9">
        <header className="flex items-center gap-3">
          <h1 className={cn(viewTitle, "min-w-0 flex-1")}>Cofre</h1>
          {upload.picker}
          {upload.status && <span aria-live="polite" className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><CircleNotchIcon aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />{upload.status}</span>}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button aria-label="Novo" className="max-md:size-11 max-md:rounded-full max-md:p-0"><PlusIcon aria-hidden="true" className="size-3.5 max-md:size-4" /><span className="max-md:hidden">Novo</span></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem disabled={newDocument.busy} onSelect={() => void newDocument.create()}><FilePlusIcon aria-hidden="true" />Novo documento</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { setFailure(""); setCreatingFolder(true); }}><FolderPlusIcon aria-hidden="true" />Nova pasta</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { setFailure(""); setCreatingCase(true); }}><BriefcaseIcon aria-hidden="true" />Novo caso</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={upload.busy} onSelect={() => upload.open()}><UploadSimpleIcon aria-hidden="true" />Enviar arquivos</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setImporting((open) => !open)}><ArrowSquareInIcon aria-hidden="true" />{importing ? "Fechar Google Drive" : "Importar do Google Drive"}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 shadow-[inset_0_-1px_0_var(--border)] max-sm:flex-col-reverse max-sm:items-stretch max-sm:shadow-none">
            <nav aria-label="Seções do Cofre" className={cn(sectionTabRow, "min-w-0 flex-1 shadow-none max-sm:shadow-[inset_0_-1px_0_var(--border)]")}>
              {driveTabs.map((value) => <Link key={value} href={driveScreenHref(value)} aria-current={tab === value ? "page" : undefined}
                className={sectionTab(tab === value)}>{driveTabLabels[value]}</Link>)}
            </nav>
            <div className="flex shrink-0 items-center justify-end gap-2 pb-1.5 max-sm:pb-0">
              {searchField}
              <ViewToggle view={view} onChange={setView} />
            </div>
          </div>

          {hasFolders && folderId && data && data.path.length > 0 && (
            <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
              <Link href={driveScreenHref(tab)} className={crumbLink}>{tab === "arquivos" ? "Arquivos" : "Cofre"}</Link>
              {data.path.map((crumb, index) => (
                <span key={crumb.id} className="flex min-w-0 items-center gap-1">
                  <CaretRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  <Link href={driveScreenHref(tab, crumb.id)} aria-current={index === data.path.length - 1 ? "page" : undefined}
                    className={cn(crumbLink, index === data.path.length - 1 && "text-foreground")}>{crumb.name}</Link>
                </span>
              ))}
            </nav>
          )}
        </div>

        {failure && <p role="alert" className="flex items-start gap-2 text-[13px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{failure}</p>}
        {importing && <DrivePanel onClose={() => setImporting(false)} onImported={() => { invalidateWorkspaceAreas(["documents", "google"]); followToMeuDrive(); }} />}

        <div ref={listRef} className="min-w-0">{content}</div>
        {data && listing.hasNextPage && (
          <div className="flex flex-col items-start gap-2">
            {moreFailed && <p role="alert" className="flex items-start gap-2 text-[13px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Não foi possível carregar mais arquivos.</p>}
            {/* aria-disabled, not disabled, so the focus stays on the button while the page loads. */}
            <Button type="button" variant="outline" aria-disabled={loadingMore || undefined} onClick={loadMore} className="aria-disabled:opacity-60">
              {loadingMore && <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
              {loadingMore ? "Carregando…" : moreFailed ? "Tentar novamente" : "Carregar mais"}
            </Button>
          </div>
        )}
      </CanvasPage>

      <NameDialog open={creatingFolder} onOpenChange={setCreatingFolder} title="Nova pasta" submitLabel="Criar pasta" busyLabel="Criando…" onSubmit={createFolder} />
      {renaming && <NameDialog open onOpenChange={(open) => { if (!open) setRenaming(null); }} title="Renomear pasta" initial={renaming.name} submitLabel="Salvar" busyLabel="Salvando…"
        onSubmit={(name) => driveWrite(`/api/drive/folders/${encodeURIComponent(renaming.id)}`, "PATCH", { name })} />}
      <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a pasta {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Só uma pasta vazia pode ser excluída.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { if (removing) void removeFolder(removing); }}>Excluir pasta</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {moving && <MoveDialog item={moving} currentFolderId={hasFolders ? folderId : undefined} onClose={() => setMoving(null)} />}
      <CaseFormDialog open={creatingCase} onOpenChange={setCreatingCase} onSaved={(record) => { invalidateWorkspaceData(); router.push(caseHref(record.id)); }} />
    </div>
  );
}

/** The initials shown in a case's square monogram badge. */
function caseMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]).join("").toLocaleUpperCase("pt-BR") || "?";
}

/** A case at the top of the listing: a calm daylight card, its monogram, name and one pure status line. */
function FolderTile({ folder, today, menu }: { folder: DriveFolderEntry; icon: typeof FolderSimpleIcon; today: string | null; menu?: ReactNode }) {
  const status = folderStatus(folder, today);
  return (
    <div role="listitem" className="group/tile relative flex min-h-[68px] min-w-0 items-center gap-3 rounded-2xl bg-pane border border-border hover:border-border-strong transition-colors duration-150 ease-(--ease) px-4 py-3 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring">
      <span aria-hidden="true" className="size-7 rounded-lg bg-muted text-foreground text-xs font-medium flex shrink-0 items-center justify-center">{caseMonogram(folder.name)}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <Link href={folder.href} prefetch={false} className="min-w-0 truncate text-[15px] font-medium outline-none after:absolute after:inset-0">{folder.name}</Link>
        <StatusText tone={status.tone} className="truncate text-[13px]">{status.text}</StatusText>
      </span>
      {menu && <span className="relative z-10 -mr-1.5 shrink-0 md:opacity-0 md:group-focus-within/tile:opacity-100 md:group-hover/tile:opacity-100 md:has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">{menu}</span>}
    </div>
  );
}

/** A Cofre folder in card view: one clean hairline row, its name, muted count and the way in. */
function FolderRow({ folder, today, menu }: { folder: DriveFolderEntry; today: string | null; menu?: ReactNode }) {
  const status = folderStatus(folder, today);
  return (
    <div role="listitem" className="group/folder relative flex min-h-12 min-w-0 items-center gap-3 border-b border-border hover:bg-pane px-2 py-2 transition-colors duration-150 ease-(--ease) has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-[-2px] has-[a:focus-visible]:outline-ring">
      <FolderSimpleIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <Link href={folder.href} prefetch={false} className="min-w-0 flex-1 truncate text-sm font-medium outline-none after:absolute after:inset-0">{folder.name}</Link>
      <StatusText tone={status.tone} className="shrink-0 truncate text-[13px] max-sm:hidden">{status.text}</StatusText>
      {menu && <span className="relative z-10 shrink-0 md:opacity-0 md:group-focus-within/folder:opacity-100 md:group-hover/folder:opacity-100 md:has-[[data-state=open]]:opacity-100 [@media(hover:none)]:opacity-100">{menu}</span>}
      <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
    </div>
  );
}

/** While the listing loads: still, muted blocks in the shape of what comes. */
function DriveLoading({ view }: { view: "grid" | "list" }) {
  if (view === "list") return (
    <div role="status" aria-label="Carregando o Cofre" className="flex flex-col gap-2">
      {Array.from({ length: 6 }, (_, index) => <span key={index} aria-hidden="true" className="h-12 rounded-md bg-muted/60" />)}
    </div>
  );
  return (
    <div role="status" aria-label="Carregando o Cofre" className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-2 @xl:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <span key={index} aria-hidden="true" className={cn("h-14 rounded-lg bg-muted/60", index >= 2 && "max-sm:hidden")} />)}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 @xl:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => <span key={index} aria-hidden="true" className="aspect-[4/5] rounded-lg bg-muted/60" />)}
      </div>
    </div>
  );
}

/** A folder's name, to create one or rename it. `onSubmit` answers with the API's message when it fails. */
function NameDialog({ open, onOpenChange, title, initial = "", submitLabel, busyLabel, onSubmit }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: string;
  submitLabel: string;
  busyLabel: string;
  onSubmit: (name: string) => Promise<string | null>;
}) {
  const id = useId();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  function close(next: boolean) {
    if (busy) return;
    if (!next) { setName(initial); setFailure(""); }
    onOpenChange(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true); setFailure("");
    const error = await onSubmit(clean);
    setBusy(false);
    if (error) { setFailure(error); return; }
    setName(initial);
    onOpenChange(false);
  }

  return (
    <CaseDialog open={open} onOpenChange={close} title={title}>
      <form onSubmit={submit} className="flex flex-col gap-[18px]">
        <Field label="Nome da pasta" htmlFor={`${id}-name`}>
          <Input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required autoFocus className="max-md:h-11" />
        </Field>
        {failure && <p role="alert" className="flex items-start gap-2 text-[13px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{failure}</p>}
        <CaseDialogFooter className="justify-end">
          <Button type="submit" disabled={!name.trim() || busy}>{busy && <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{busy ? busyLabel : submitLabel}</Button>
        </CaseDialogFooter>
      </form>
    </CaseDialog>
  );
}

/**
 * "Mover para…": the Drive's folders, one level at a time, with the trail back to Meu Drive. The item
 * goes to the level on screen. `currentFolderId` is where it is now, when the listing knows it.
 */
function MoveDialog({ item, currentFolderId, onClose }: { item: Movable; currentFolderId: string | null | undefined; onClose: () => void }) {
  const [at, setAt] = useState<string | null>(currentFolderId ?? null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const level = useWorkspaceQuery<DriveListing>(["drive", "picker", at ?? ""], `${driveApiHref("meu-drive", at)}&limit=1`, { keepPrevious: false });
  const folders = level.data?.folders.filter((folder) => folder.kind === "drive-folder") ?? [];
  const path = level.data?.path ?? [];
  const already = currentFolderId !== undefined && at === currentFolderId;

  async function move() {
    setBusy(true); setFailure("");
    const error = await moveItem(item, at);
    setBusy(false);
    if (error) { setFailure(error); return; }
    onClose();
  }

  const crumb = "inline-flex min-h-11 max-w-44 items-center truncate rounded-md px-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring md:min-h-7";
  return (
    <CaseDialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }} title={`Mover ${item.title}`} description="Escolha a pasta. Mover não muda quem pode ver.">
      <nav aria-label="Trilha da pasta" className="flex flex-wrap items-center gap-0.5 text-[13px] text-muted-foreground">
        <button type="button" className={cn(crumb, at === null && "text-foreground")} aria-current={at === null ? "location" : undefined} onClick={() => setAt(null)}>Cofre</button>
        {path.map((step, index) => (
          <span key={step.id} className="flex min-w-0 items-center gap-0.5">
            <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0" />
            <button type="button" className={cn(crumb, index === path.length - 1 && "text-foreground")} aria-current={index === path.length - 1 ? "location" : undefined}
              onClick={() => setAt(step.id)}>{step.name}</button>
          </span>
        ))}
      </nav>
      <div className="-mx-2 flex max-h-72 min-h-24 flex-col overflow-y-auto">
        {level.error && !level.data ? (
          <div className="flex flex-col items-start gap-2 px-2 py-2">
            <p role="alert" className="text-[13px] text-destructive">{queryErrorMessage(level.error, "Não foi possível abrir esta pasta.")}</p>
            <Button variant="outline" size="sm" onClick={() => void level.refetch()}>Tentar novamente</Button>
          </div>
        ) : !level.data ? (
          <div role="status" aria-label="Carregando as pastas" className="flex flex-col gap-1.5 px-2">
            {Array.from({ length: 3 }, (_, index) => <span key={index} aria-hidden="true" className="h-9 rounded-md bg-muted/60" />)}
          </div>
        ) : folders.length ? folders.map((folder) => (
          <button key={folder.id} type="button" onClick={() => setAt(folder.id)}
            className="flex min-h-11 items-center gap-3 rounded-md px-2 text-left text-[13.5px] transition-colors duration-150 ease-(--ease) hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring md:min-h-9">
            <FolderSimpleIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{folder.name}</span>
            <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        )) : <p className="px-2 py-3 text-[13px] text-muted-foreground">Nenhuma pasta aqui.</p>}
      </div>
      {failure && <p role="alert" className="flex items-start gap-2 text-[13px] text-destructive"><WarningCircleIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{failure}</p>}
      <CaseDialogFooter className="justify-end">
        <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button type="button" onClick={() => void move()} disabled={busy || already || (at !== null && !level.data)}>
          {busy && <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{already ? "Já está aqui" : "Mover para cá"}
        </Button>
      </CaseDialogFooter>
    </CaseDialog>
  );
}
