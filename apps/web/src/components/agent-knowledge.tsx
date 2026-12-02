"use client";

import { useId, useRef, useState } from "react";
import { CircleNotchIcon, FileTextIcon, UploadSimpleIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { EmptyState, InlineError, SettingsSection, UsageBar, errorMessage, thousands } from "@/components/agent-settings-parts";
import { DOCUMENT_ACCEPT } from "@/lib/ai-modalities";
import type { Knowledge, KnowledgeCandidate, KnowledgeMode, KnowledgeScope } from "@/lib/agent-knowledge";

export type KnowledgeState = { office: Knowledge[]; personal: Knowledge[]; budget: number };
type KnowledgeEntry = { item: Knowledge; scope: KnowledgeScope; copies: { item: Knowledge; scope: KnowledgeScope }[] };

const modeLabel: Record<KnowledgeMode, string> = { always: "Ler sempre", search: "Buscar quando precisar" };
const modeHelp: Record<KnowledgeMode, string> = {
  always: "O texto vai junto em toda conversa. Bom para documentos curtos que valem sempre, como um manual de redação.",
  search: "A Justisia procura no documento só quando o assunto pede. Bom para documentos longos, como contratos e modelos.",
};
const statusLabel: Record<string, string> = { queued: "Na fila", processing: "Processando", ready: "Pronto", failed: "Falhou no processamento" };
// Short documents are cheap to read every time; longer ones default to search.
const defaultMode = (characters: number): KnowledgeMode => characters > 0 && characters <= 10_000 ? "always" : "search";

/** Mirrors the prompt: ready always-read documents, office first, each document once. */
function knowledgeEntries(state: KnowledgeState) {
  const byDocument = new Map<string, KnowledgeEntry>();
  for (const scope of ["office", "personal"] as const) {
    for (const item of state[scope]) {
      const existing = byDocument.get(item.documentId);
      if (existing) existing.copies.push({ item, scope });
      else byDocument.set(item.documentId, { item, scope, copies: [{ item, scope }] });
    }
  }
  return [...byDocument.values()];
}

export function AgentKnowledge({ initial, initialCandidates }: { initial: KnowledgeState; initialCandidates: KnowledgeCandidate[] }) {
  const [state, setState] = useState(initial);
  const [candidates, setCandidates] = useState(initialCandidates);
  const [seed, setSeed] = useState(initial);
  if (seed !== initial) { setSeed(initial); setState(initial); setCandidates(initialCandidates); }
  const entries = knowledgeEntries(state);
  const used = entries.filter(({ item }) => item.mode === "always" && item.status === "ready").reduce((sum, { item }) => sum + item.characters, 0);
  const update = (scope: KnowledgeScope, change: (items: Knowledge[]) => Knowledge[]) => setState((current) => ({ ...current, [scope]: change(current[scope]) }));

  return (
    <SettingsSection id="knowledge-heading" title="Conhecimento"
      description="Documentos do Cofre que a Justisia consulta. Para cada um, escolha se ele é lido em toda conversa ou só consultado quando o assunto pede."
      meter={<UsageBar label="Leitura fixa" used={used} limit={state.budget}
        valueText={`${thousands(used)} de ${thousands(state.budget)}`}
        caption={used > state.budget ? "O que passar do limite será buscado quando precisar." : undefined} />}>
      <KnowledgeGroup entries={entries} candidates={candidates}
        onChange={update} onUploaded={(item) => setCandidates((list) => [item, ...list])} />
    </SettingsSection>
  );
}

function KnowledgeGroup({ entries, candidates, onChange, onUploaded }: {
  entries: KnowledgeEntry[]; candidates: KnowledgeCandidate[];
  onChange: (scope: KnowledgeScope, change: (items: Knowledge[]) => Knowledge[]) => void;
  onUploaded: (item: KnowledgeCandidate) => void;
}) {
  const [busy, setBusy] = useState<"" | "add" | "upload">("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const selectId = useId();
  const available = candidates.filter((candidate) => !entries.some(({ item }) => item.documentId === candidate.id));

  async function add(documentId: string, mode: KnowledgeMode) {
    setError("");
    const response = await fetch("/api/agent/knowledge", {
      method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
      body: JSON.stringify({ scope: "personal", documentId, mode, note: "" }),
    });
    if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível adicionar o documento."));
    const { knowledge } = await response.json() as { knowledge: Knowledge };
    onChange("personal", (list) => [...list, knowledge]);
  }

  async function choose(documentId: string) {
    const candidate = candidates.find((item) => item.id === documentId);
    setBusy("add");
    try { await add(documentId, defaultMode(candidate?.characters ?? 0)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível adicionar o documento."); }
    finally { setBusy(""); }
  }

  async function upload(file: File) {
    setBusy("upload");
    setError("");
    try {
      // Stored in the Cofre library like any upload; it is searchable once processing ends.
      const form = new FormData();
      form.set("file", file);
      form.set("scope", "library");
      const response = await fetch("/api/vault/documents", { method: "POST", body: form, cache: "no-store" });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível enviar o arquivo."));
      const { document } = await response.json() as { document: { id: string; name: string; status: string } };
      onUploaded({ id: document.id, name: document.name, status: document.status, characters: 0, caseName: null });
      await add(document.id, "search");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar o arquivo.");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const controls = (
    <>
      <input ref={fileRef} type="file" accept={DOCUMENT_ACCEPT} className="sr-only" tabIndex={-1}
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <Button type="button" variant={entries.length ? "outline" : "default"} disabled={Boolean(busy)} onClick={() => fileRef.current?.click()}>
        {busy === "upload" ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <UploadSimpleIcon aria-hidden="true" />}Enviar arquivo
      </Button>
      <label htmlFor={selectId} className="sr-only">Adicionar do Cofre</label>
      <select id={selectId} value="" disabled={Boolean(busy) || available.length === 0}
        onChange={(event) => { if (event.target.value) void choose(event.target.value); }}
        className="h-11 min-w-0 max-w-full flex-1 bg-background text-[13.5px] md:h-[34px] md:max-w-72">
        <option value="">{available.length ? "Ou adicionar do Cofre" : "Nenhum outro documento no Cofre"}</option>
        {available.map((item) => <option key={item.id} value={item.id}>{item.caseName ? `${item.name} · ${item.caseName}` : item.name}</option>)}
      </select>
      {busy === "add" && <span role="status" className="text-[13px] text-muted-foreground">Adicionando…</span>}
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      {entries.length === 0 ? (
        <EmptyState title="Nenhum documento ainda" actions={controls}>
          Adicione manuais de redação, modelos ou contratos do escritório. A Justisia passa a consultá-los para responder e redigir no seu padrão, sem que você precise anexar de novo a cada conversa.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {entries.map(({ item, copies }) => (
              <KnowledgeRow key={item.documentId} copies={copies} item={item} editable
                onSaved={(scope, next) => onChange(scope, (list) => list.map((entry) => entry.id === next.id ? next : entry))}
                onRemoved={(scope, id) => onChange(scope, (list) => list.filter((entry) => entry.id !== id))} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">{controls}</div>
        </>
      )}
      <InlineError message={error} />
    </div>
  );
}

function KnowledgeRow({ copies, item, editable, onSaved, onRemoved }: {
  copies: KnowledgeEntry['copies']; item: Knowledge; editable: boolean;
  onSaved: (scope: KnowledgeScope, item: Knowledge) => void; onRemoved: (scope: KnowledgeScope, id: string) => void;
}) {
  const [note, setNote] = useState(item.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  async function save(mode: KnowledgeMode, nextNote: string) {
    setBusy(true);
    setError("");
    try {
      for (const { item: copy, scope } of copies) {
        const response = await fetch(`/api/agent/knowledge/${encodeURIComponent(copy.id)}`, {
          method: "PUT", headers: { "content-type": "application/json" }, cache: "no-store",
          body: JSON.stringify({ scope, mode, note: nextNote, version: copy.version }),
        });
        if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível salvar."));
        const saved = (await response.json() as { knowledge: Knowledge }).knowledge;
        setNote(saved.note);
        onSaved(scope, saved);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar.");
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      for (const { item: copy, scope } of copies) {
        const response = await fetch(`/api/agent/knowledge/${encodeURIComponent(copy.id)}?scope=${scope}`, { method: "DELETE", cache: "no-store" });
        if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível remover."));
        onRemoved(scope, copy.id);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível remover.");
      setBusy(false);
    }
  }

  const meta = item.status === "ready" ? `${thousands(item.characters)} caracteres` : statusLabel[item.status] ?? item.status;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-baseline md:gap-2.5">
          <span className="truncate text-sm font-medium">{item.name}</span>
          <span className="text-[12.5px] text-muted-foreground md:text-[13.5px]">{editable ? meta : `${modeLabel[item.mode]} · ${meta}`}</span>
        </div>
        {editable && <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()} aria-label={`Remover ${item.name}`}>Remover</Button>}
      </div>

      {editable ? (
        <>
          <div className="flex flex-col gap-1.5">
            <fieldset disabled={busy} className="min-w-0">
              <legend className="sr-only">Como a Justisia usa {item.name}</legend>
              <div className="inline-flex max-w-full rounded-full bg-muted p-0.5 max-md:flex">
                {(Object.keys(modeLabel) as KnowledgeMode[]).map((mode) => (
                  <label key={mode} className="relative flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full px-3.5 text-center text-[13px] leading-tight text-muted-foreground transition-colors duration-150 ease-(--ease) has-[:checked]:bg-background has-[:checked]:font-medium has-[:checked]:text-foreground has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 md:min-h-8">
                    <input type="radio" name={`${id}-mode`} value={mode} checked={item.mode === mode} className="sr-only"
                      onChange={() => { if (item.mode !== mode) void save(mode, note); }} />
                    {modeLabel[mode]}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-[13px] text-muted-foreground">{modeHelp[item.mode]}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-note`} className="text-xs text-muted-foreground">Quando usar (opcional)</label>
            <input id={`${id}-note`} value={note} maxLength={300} disabled={busy} placeholder="Ex.: ao redigir contratos de locação"
              onChange={(event) => setNote(event.target.value)}
              onBlur={() => { if (note.trim() !== item.note) void save(item.mode, note); }}
              onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
              className="h-11 w-full rounded-full border border-input bg-background px-4 text-base placeholder:text-subtle-foreground md:h-9 md:text-sm" />
          </div>
        </>
      ) : item.note && <p className="text-sm text-muted-foreground">{item.note}</p>}
      <InlineError message={error} />
    </div>
  );
}
