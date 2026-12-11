"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { CircleNotchIcon, UserIcon } from "@/components/ui/icons";
import { CanvasTrail } from "@/components/canvas/canvas-controls";
import { CanvasHeader, CanvasPage } from "@/components/canvas/canvas-page";
import { CanvasMeta } from "@/components/shell/shell-context";
import { EmptyState, InlineError, SettingsSection, errorMessage } from "@/components/agent-settings-parts";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MEMORY_ENTRY_MAX, memoryEntryProblem, type MemoryEntry } from "@/lib/agent-memory-entries";
import type { WorkingMemoryView } from "@/lib/agent-memory";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", {
  day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo",
});

const emptyView = (view: WorkingMemoryView): WorkingMemoryView => ({ ...view, createdAt: null, updatedAt: null, lastChangeBy: null, sections: [], entryCount: 0, totalChars: 0 });

/** Perfil → Memória da Justisia: everything Justisia kept about the person, to read, correct or erase. */
export function MemoryPage({ initial, inferred: initialInferred = [] }: { initial: WorkingMemoryView; inferred?: string[] }) {
  const [view, setView] = useState(initial);
  const [inferred, setInferred] = useState(initialInferred);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const empty = view.entryCount === 0;

  const changed = (next: WorkingMemoryView, message: string) => { setView(next); setEditing(null); setNotice(message); };

  return (
    <>
      <CanvasMeta title="Perfil" subject={{ kind: "module", slug: "profile", title: "Perfil" }} />
      <CanvasTrail back={{ href: "/app/profile", label: "Perfil" }} icon={<UserIcon />} current="Memória da Justisia" />
      <CanvasPage className="md:gap-12 [&_[data-slot=button]]:min-h-11 md:[&_[data-slot=button]]:min-h-[34px]">
        <div className="flex flex-col gap-3">
          <CanvasHeader eyebrow="Perfil" title="Memória da Justisia"
            actions={<Button asChild variant="outline"><Link href="/app/profile/justisia">Personalizar Justisia</Link></Button>} />
          <p className="max-w-2xl text-[14.5px] leading-[1.6] text-muted-foreground">
            O que a Justisia guardou sobre você e o seu jeito de trabalhar, para não perguntar de novo a cada conversa. Só você vê esta memória, e ela vale para este escritório.
          </p>
        </div>

        <SettingsSection id="memory-notes" title="O que a Justisia anotou"
          description="Preferências, atuação e pedidos para lembrar. A Justisia lê estas anotações antes de responder. Corrija o que estiver errado ou apague o que não deve mais valer."
          meter={!empty && view.updatedAt ? (
            <p className="text-[12.5px] text-muted-foreground sm:text-right">
              {view.entryCount.toLocaleString("pt-BR")} de {view.maxEntries.toLocaleString("pt-BR")} {view.entryCount === 1 ? "anotação" : "anotações"} · {view.totalChars.toLocaleString("pt-BR")} de {view.maxChars.toLocaleString("pt-BR")} caracteres<br />
              Atualizada em {when(view.updatedAt)}{view.lastChangeBy ? ` ${view.lastChangeBy === "person" ? "por você" : "pela Justisia"}` : ""}
            </p>
          ) : undefined}>
          {empty ? (
            <EmptyState title="A Justisia ainda não anotou nada">
              Conforme vocês conversam, a Justisia guarda o que ajuda nas próximas conversas: como você prefere as respostas, em que área atua, o que pediu para lembrar. Você também pode pedir direto, como “lembre que prefiro respostas curtas”. Tudo aparece aqui, e você edita ou apaga quando quiser.
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-5">
              {view.sections.map((section) => (
                <div key={section.entries[0].id} className="flex flex-col gap-1.5">
                  {section.heading && <h3 className="text-[13px] font-medium text-muted-foreground">{section.heading}</h3>}
                  <div className="flex flex-col rounded-xl border border-border bg-card p-1.5">
                    {section.entries.map((entry) => (
                      <NoteRow key={`${view.version}:${entry.id}`} entry={entry} version={view.version} editing={editing === entry.id}
                        onEdit={() => { setEditing(entry.id); setNotice(""); }} onCancel={() => setEditing(null)}
                        onChanged={changed} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {notice && <p role="status" className="text-[13.5px]">{notice}</p>}
        </SettingsSection>

        {inferred.length > 0 && (
          <SettingsSection id="memory-inferred" title="O que a Justisia concluiu"
            description="Conclusões que a Justisia tirou das suas conversas ao longo do tempo. São inferências e podem estar erradas. Elas não são editadas uma a uma: para tirá-las, apague toda a memória.">
            <div className="flex flex-col rounded-xl border border-border bg-card p-1.5">
              {inferred.map((line, index) => <p key={index} className="px-3 py-2.5 text-sm">{line}</p>)}
            </div>
          </SettingsSection>
        )}

        <SettingsSection id="memory-reset" title="Apagar toda a memória"
          description="A Justisia esquece as anotações e o que concluiu sobre você. Suas conversas e documentos continuam como estão, e a Justisia volta a aprender do zero.">
          <ResetMemory disabled={empty && inferred.length === 0} onCleared={() => { setView(emptyView(view)); setInferred([]); setEditing(null); setNotice("A memória da Justisia foi apagada."); }} />
        </SettingsSection>
      </CanvasPage>
    </>
  );
}

function NoteRow({ entry, version, editing, onEdit, onCancel, onChanged }: {
  entry: MemoryEntry; version: string; editing: boolean;
  onEdit: () => void; onCancel: () => void; onChanged: (view: WorkingMemoryView, message: string) => void;
}) {
  const [text, setText] = useState(entry.text);
  const [busy, setBusy] = useState<"" | "save" | "delete">("");
  const [error, setError] = useState("");
  const id = useId();
  const problem = memoryEntryProblem(text);

  async function send(init: RequestInit, url: string, fallback: string, message: string, kind: "save" | "delete") {
    setBusy(kind);
    setError("");
    try {
      const response = await fetch(url, { ...init, cache: "no-store" });
      if (!response.ok) throw new Error(await errorMessage(response, fallback));
      onChanged((await response.json() as { memory: WorkingMemoryView }).memory, message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallback);
    } finally { setBusy(""); }
  }

  const save = () => send({ method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ version, text }) },
    `/api/agent/memory/entries/${encodeURIComponent(entry.id)}`, "Não foi possível salvar a anotação.", "Anotação salva.", "save");
  const remove = () => send({ method: "DELETE" }, `/api/agent/memory/entries/${encodeURIComponent(entry.id)}?version=${version}`,
    "Não foi possível apagar a anotação.", "Anotação apagada.", "delete");

  if (editing) {
    return (
      <form onSubmit={(event) => { event.preventDefault(); if (!problem) void save(); }} className="grid gap-3 rounded-lg bg-muted/60 p-3" aria-label="Editar anotação">
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-text`} className="sr-only">Anotação</label>
          <Textarea id={`${id}-text`} value={text} onChange={(event) => setText(event.target.value)} maxLength={MEMORY_ENTRY_MAX} autoFocus
            aria-describedby={`${id}-count`} aria-invalid={Boolean(text.trim() && problem) || undefined} className="min-h-20" />
          <p id={`${id}-count`} className="text-xs text-muted-foreground">{text.trim().length.toLocaleString("pt-BR")} de {MEMORY_ENTRY_MAX.toLocaleString("pt-BR")} caracteres</p>
          {text.trim() && problem && <p className="text-xs text-destructive">{problem}</p>}
        </div>
        <InlineError message={error} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={Boolean(busy) || Boolean(problem) || text.trim() === entry.text}>
            {busy === "save" && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Salvar
          </Button>
          <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => { setText(entry.text); setError(""); onCancel(); }}>Cancelar</Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-1 rounded-lg px-3 py-2.5 md:flex-row md:items-start md:gap-4">
      <p className="min-w-0 flex-1 break-words text-sm md:pt-1.5">{entry.text}</p>
      <div className="flex shrink-0 items-center gap-1 max-md:-ml-3">
        <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => { setText(entry.text); onEdit(); }} aria-label={`Editar anotação: ${entry.text}`}>Editar</Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="ghost" disabled={Boolean(busy)} aria-label={`Apagar anotação: ${entry.text}`}>
              {busy === "delete" && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Apagar
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Apagar esta anotação?</AlertDialogTitle>
              <AlertDialogDescription>“{entry.text}” deixa de valer imediatamente nas próximas conversas e documentos.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction onClick={() => void remove()}>Apagar anotação</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {error && <InlineError message={error} className="md:basis-full" />}
    </div>
  );
}

function ResetMemory({ disabled, onCleared }: { disabled: boolean; onCleared: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function clear() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/agent/memory", { method: "DELETE", cache: "no-store" });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível apagar a memória."));
      onCleared();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível apagar a memória.");
    } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="destructive" disabled={disabled || busy}>
            {busy && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Apagar toda a memória
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar toda a memória da Justisia?</AlertDialogTitle>
            <AlertDialogDescription>A Justisia esquece tudo o que anotou e concluiu sobre você neste escritório. Isso não pode ser desfeito. Suas conversas e documentos não são apagados.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void clear()}>Apagar tudo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {disabled && <p className="text-[13px] text-muted-foreground">Não há nada para apagar.</p>}
      <InlineError message={error} />
    </div>
  );
}
