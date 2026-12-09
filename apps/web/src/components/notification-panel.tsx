"use client";

import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { ArchiveIcon, BellIcon, CircleNotchIcon, TrashIcon } from "@/components/ui/icons";
import { Hint } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { NotificationView } from "@/lib/notifications/contracts";
import { cn } from "@/lib/utils";
import { sectionTab, sectionTabRow } from "@/components/section-tabs";

type Page = { notifications: NotificationView[]; nextCursor: string | null };
type Tab = "new" | "archived";

function readError(response: Response, fallback: string) {
  return response.json().then((value: { error?: string }) => value.error || fallback).catch(() => fallback);
}
const timeLabel = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
function broadcastChange() {
  if (!('BroadcastChannel' in window)) return;
  const channel = new BroadcastChannel('k5-notifications');
  channel.postMessage({ type: 'changed' });
  channel.close();
}

/** The bell beside Instalar. The unread count rides on it as a brand dot and in its label. */
export const NotificationTrigger = forwardRef<HTMLButtonElement, { unread: number; onOpen: (opener: HTMLElement) => void; className?: string }>(
  function NotificationTrigger({ unread, onOpen, className }, ref) {
    const label = unread > 0 ? `Notificações, ${unread} não ${unread === 1 ? "lida" : "lidas"}` : "Notificações";
    return <Button ref={ref} variant="ghost" size="icon" onClick={event => onOpen(event.currentTarget)} aria-label={label} title={label}
      className={cn("relative size-11 text-muted-foreground hover:text-foreground md:size-9", className)}>
      <BellIcon aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true" className="absolute top-2 right-2 size-1.5 rounded-full bg-brand" />}
    </Button>;
  });

/**
 * Notifications as a panel beside the menu: what is new, and what was already read or archived.
 * Reading or archiving moves an item out of "Novas"; preferences live elsewhere.
 */
export function NotificationPanel({ open, onOpenChange, onCloseFocus }: { open: boolean; onOpenChange: (open: boolean) => void; onCloseFocus: () => void }) {
  const [tab, setTab] = useState<Tab>("new");
  const [items, setItems] = useState<NotificationView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Notifications on their way to Arquivadas: each leaves the list at once and comes back if refused.
  const [archiving, setArchiving] = useState(0);
  const working = busy !== null || archiving > 0;
  const [error, setError] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  const generation = useRef(0);
  const pending = useRef<AbortController | null>(null);
  const deleting = useRef(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const invalidateRequests = useCallback(() => {
    pending.current?.abort();
    return ++generation.current;
  }, []);

  const load = useCallback(async (view: Tab, cursor?: string) => {
    if (deleting.current) return;
    const current = invalidateRequests();
    const controller = new AbortController();
    pending.current = controller;
    if (!navigator.onLine) { setError("Sem conexão. As notificações serão atualizadas quando você voltar."); return; }
    setError("");
    if (cursor) setLoadingMore(true); else setLoading(true);
    const params = new URLSearchParams(view === "new" ? { unreadOnly: "true", limit: "25" } : { archived: "true", limit: "25" });
    if (cursor) params.set("cursor", cursor);
    try {
      const response = await fetch(`/api/notifications?${params}`, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error(await readError(response, "Não foi possível carregar as notificações."));
      const page = await response.json() as Page;
      if (current !== generation.current) return;
      setItems(current => cursor ? [...current, ...page.notifications] : page.notifications);
      setNextCursor(page.nextCursor);
    } catch (value) {
      if (current !== generation.current || controller.signal.aborted) return;
      setError(value instanceof Error ? value.message : "Não foi possível carregar as notificações.");
    } finally { if (current === generation.current) { setLoading(false); setLoadingMore(false); } }
  }, [invalidateRequests]);

  // Opening the panel starts on "Novas" with a fresh list.
  const [openedFor, setOpenedFor] = useState(false);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) { setTab("new"); setItems([]); setNextCursor(null); setLoading(true); }
  }

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void load(tab), 0);
    const refresh = () => void load(tab);
    const onWorkerMessage = (event: MessageEvent) => { if (event.data?.type === "K5_NOTIFICATION") refresh(); };
    channel.current = "BroadcastChannel" in window ? new BroadcastChannel("k5-notifications") : null;
    channel.current?.addEventListener("message", refresh);
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    return () => {
      invalidateRequests();
      window.clearTimeout(timer);
      channel.current?.close(); channel.current = null;
      navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
    };
  }, [open, tab, load, invalidateRequests]);

  function changeTab(next: Tab) {
    if (next === tab) return;
    invalidateRequests();
    setTab(next); setItems([]); setNextCursor(null); setLoading(true);
  }

  async function write(path: string, body?: unknown) {
    const response = await fetch(path, {
      method: "POST", headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(await readError(response, "Não foi possível salvar a alteração."));
    // Other tabs and the menu's unread count follow.
    broadcastChange();
  }

  async function archive(item: NotificationView) {
    invalidateRequests();
    const at = items.findIndex(({ id }) => id === item.id);
    setError(""); setArchiving(count => count + 1);
    setItems(current => current.filter(({ id }) => id !== item.id));
    try { await write(`/api/notifications/${encodeURIComponent(item.id)}/archive`); }
    catch (value) {
      setItems(current => current.some(({ id }) => id === item.id) ? current : [...current.slice(0, at), item, ...current.slice(at)]);
      setError(value instanceof Error ? value.message : "Não foi possível arquivar.");
    }
    finally { setArchiving(count => count - 1); }
  }

  async function archiveAll() {
    const first = items[0];
    if (!first) return;
    invalidateRequests();
    setBusy("all"); setError("");
    try { await write("/api/notifications/read-all", { createdAt: first.createdAt, id: first.id }); await load("new"); }
    catch (value) { setError(value instanceof Error ? value.message : "Não foi possível arquivar as notificações."); }
    finally { setBusy(null); }
  }

  async function deleteAll() {
    let deleted = false;
    deleting.current = true;
    invalidateRequests();
    setBusy('delete'); setError('');
    try {
      const response = await fetch('/api/notifications', { method: 'DELETE' });
      if (!response.ok) throw new Error(await readError(response, 'Não foi possível excluir as notificações.'));
      setItems([]); setNextCursor(null);
      deleted = true;
      broadcastChange();
    } catch (value) {
      setError(value instanceof Error ? value.message : 'Não foi possível excluir as notificações.');
    } finally {
      deleting.current = false;
      setBusy(null);
      setLoading(false); setLoadingMore(false);
      if (deleted) await load(tab);
    }
  }

  const tabStyle = (active: boolean) => sectionTab(active, "max-md:h-11");

  return <><Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent overlayClassName="bg-overlay/20" style={{ translate: 'none' }}
      className="notification-panel flex w-[calc(100%-2rem)] max-w-lg max-h-[calc(100dvh-8rem)] flex-col gap-0 rounded-xl p-0 sm:max-w-lg md:max-h-[min(36rem,calc(100dvh-2rem))]"
      onCloseAutoFocus={event => { event.preventDefault(); onCloseFocus(); }}>
      {/* Only the list scrolls: the title and the tab row keep their height however long it gets.
          On a phone the title row is as tall as the 44px Fechar (12px from the top), so it never overlaps the tab row's buttons. */}
      <div className="shrink-0 px-5 pt-5 pr-12 max-md:flex max-md:h-14 max-md:items-center max-md:pt-3 max-md:pr-16"><DialogTitle>Notificações</DialogTitle></div>
      <div className={cn(sectionTabRow, "shrink-0 items-center px-5")}>
        <button type="button" disabled={working} aria-pressed={tab === "new"} onClick={() => changeTab("new")} className={tabStyle(tab === "new")}>Novas</button>
        <button type="button" disabled={working} aria-pressed={tab === "archived"} onClick={() => changeTab("archived")} className={tabStyle(tab === "archived")}>Arquivadas</button>
        {/* Two quiet icon buttons at the end of the tabs; their names show on hover and reach screen readers. */}
        <div className="ml-auto flex items-center gap-0.5">
          {tab === "new" && items.length > 1 && <Hint label="Arquivar todas"><Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={busy === "all" ? "Arquivando…" : "Arquivar todas"} disabled={working} onClick={() => void archiveAll()}>
            {busy === "all" ? <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <ArchiveIcon className="size-4" aria-hidden="true" />}</Button></Hint>}
          <Hint label="Excluir todas"><Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={busy === "delete" ? "Excluindo…" : "Excluir todas"} disabled={working} onClick={() => setConfirmDelete(true)}>
            {busy === "delete" ? <CircleNotchIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <TrashIcon className="size-4" aria-hidden="true" />}</Button></Hint>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5">
        {error && <p role="alert" className="py-4 text-sm text-destructive">{error}</p>}
        {loading ? <p role="status" className="py-8 text-sm text-subtle-foreground">Carregando notificações…</p>
          : items.length === 0 ? !error && <p className="py-10 text-center text-sm text-subtle-foreground">{tab === "new" ? "Nenhuma notificação nova." : "Nenhuma notificação arquivada."}</p>
          : <div className="-mx-2 flex flex-col gap-0.5 py-2">{items.map(item => <article key={item.id} className="flex items-start gap-2 rounded-md px-2 py-2.5 transition-colors duration-150 ease-(--ease) hover:bg-accent">
            <a href={item.href} onClick={() => onOpenChange(false)} className="min-w-0 flex-1 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <h3 className={tab === "new" ? "text-sm font-medium" : "text-sm text-muted-foreground"}>{item.title}</h3>
              {item.summary && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{item.summary}</p>}
              <p className="mt-1 font-mono text-[12.5px] text-muted-foreground">{timeLabel.format(new Date(item.createdAt))}</p>
            </a>
            {tab === "new" && <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" disabled={busy !== null} onClick={() => void archive(item)} aria-label={`Arquivar ${item.title}`} title="Arquivar">
              <ArchiveIcon aria-hidden="true" />
            </Button>}
          </article>)}</div>}
        {nextCursor && !loading && <div className="py-3"><Button variant="outline" className="w-full" disabled={loadingMore} onClick={() => void load(tab, nextCursor)}>{loadingMore ? "Carregando…" : "Carregar mais"}</Button></div>}
      </div>
    </DialogContent>
  </Dialog>
    <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Excluir todas as notificações?</AlertDialogTitle>
          <AlertDialogDescription>As notificações novas e arquivadas serão excluídas da sua conta. Esta ação não pode ser desfeita.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => void deleteAll()}>Excluir todas</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
