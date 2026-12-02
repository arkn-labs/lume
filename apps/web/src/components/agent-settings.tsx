"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { CircleNotchIcon, FileTextIcon, UploadSimpleIcon, UserIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { CanvasTrail } from "@/components/canvas/canvas-controls";
import { CanvasHeader, CanvasPage } from "@/components/canvas/canvas-page";
import { CanvasMeta } from "@/components/shell/shell-context";
import type { TemplateCandidate, TemplateView } from "@/lib/agent-profile";
import { AgentRules, type RulesState } from "@/components/agent-rules";
import { AgentKnowledge, type KnowledgeState } from "@/components/agent-knowledge";
import { OfficeProfileSettings } from "@/components/office-profile-settings";
import { EmptyState, InlineError, SettingsSection, errorMessage } from "@/components/agent-settings-parts";
import type { KnowledgeCandidate } from "@/lib/agent-knowledge";
import type { OfficeProfileCard } from "@/lib/office-profile-contract";
import type { StyleExtractionJobView } from "@/lib/style-extraction";
import { lumeProfilePages } from "@/lib/navigation";

type Templates = { office: TemplateView | null; personal: TemplateView | null };

const statusLabel: Record<string, string> = { queued: "Na fila", processing: "Processando", ready: "Pronto", failed: "Falhou no processamento" };

export function AgentSettings({
  initialTemplates,
  initialCandidates,
  initialRules,
  initialKnowledge,
  knowledgeCandidates,
  initialOfficeProfile,
  initialStyleJobs = [],
  gmailConnected = false,
}: {
  initialTemplates: Templates;
  initialCandidates: TemplateCandidate[];
  initialRules: RulesState;
  initialKnowledge: KnowledgeState;
  knowledgeCandidates: KnowledgeCandidate[];
  initialOfficeProfile?: OfficeProfileCard;
  initialStyleJobs?: StyleExtractionJobView[];
  gmailConnected?: boolean;
}) {
  const [templates, setTemplates] = useState(initialTemplates);
  const [candidates, setCandidates] = useState(initialCandidates);
  const [seed, setSeed] = useState(initialTemplates);
  if (seed !== initialTemplates) { setSeed(initialTemplates); setTemplates(initialTemplates); setCandidates(initialCandidates); }

  return (
    <>
      <CanvasMeta title="Perfil" subject={{ kind: "module", slug: "profile", title: "Perfil" }} />
      <CanvasTrail back={{ href: "/app/profile", label: "Perfil" }} icon={<UserIcon />} current="Personalizar Justisia" />
      <CanvasPage className="md:gap-12 [&_[data-slot=button]]:min-h-11 md:[&_[data-slot=button]]:min-h-[34px]">
        <div className="flex flex-col gap-3">
          <CanvasHeader eyebrow="Perfil" title="Personalizar Justisia"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline"><Link href="/app/onboarding">Configuração inicial</Link></Button>
                <Button asChild variant="outline"><Link href={lumeProfilePages.memory.href}>{lumeProfilePages.memory.label}</Link></Button>
              </div>
            } />
          <p className="max-w-2xl text-[14.5px] leading-[1.6] text-muted-foreground">
            Ensine a Justisia a escrever e a trabalhar como o seu escritório: perfil institucional, regras de redação, documentos que ela deve conhecer e o Word com o seu timbrado. O que você define aqui vale para as suas conversas e para os documentos que a Justisia produz.
          </p>
        </div>

        {initialOfficeProfile && (
          <OfficeProfileSettings
            initialProfile={initialOfficeProfile}
            initialJobs={initialStyleJobs}
            gmailConnected={gmailConnected}
          />
        )}

        <AgentRules initial={initialRules} />

        <AgentKnowledge initial={initialKnowledge} initialCandidates={knowledgeCandidates} />

        <SettingsSection id="template-heading" title="Modelo de documento"
          description="O Word com o timbrado do escritório. Documentos e minutas da Justisia saem nele ao exportar, quando nenhum outro modelo foi escolhido."
          meter={<p className="text-[12.5px] text-muted-foreground">{(templates.personal ?? templates.office) ? "Timbrado em uso" : "Sem timbrado"}</p>}>
          <TemplateBlock current={templates.personal ?? templates.office}
            candidates={candidates} onChange={setTemplates} onUploaded={(document) => setCandidates((list) => [document, ...list])} />
        </SettingsSection>
      </CanvasPage>
    </>
  );
}

function TemplateBlock({ current, candidates, onChange, onUploaded }: {
  current: TemplateView | null;
  candidates: TemplateCandidate[];
  onChange: (templates: Templates) => void;
  onUploaded: (document: TemplateCandidate) => void;
}) {
  const [busy, setBusy] = useState<"" | "save" | "upload">("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const selectId = useId();

  async function choose(documentId: string | null) {
    setBusy("save");
    setError("");
    try {
      const response = await fetch("/api/agent/template", {
        method: "PUT", headers: { "content-type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ scope: "personal", documentId }),
      });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível salvar o modelo."));
      onChange(await response.json() as Templates);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar o modelo.");
    } finally { setBusy(""); }
  }

  async function upload(file: File) {
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setError("Envie o modelo em Word (.docx). PDF não preserva cabeçalho e rodapé editáveis.");
      return;
    }
    setBusy("upload");
    setError("");
    try {
      // The file goes to the Cofre library like any other upload; the template only points at it.
      const form = new FormData();
      form.set("file", file);
      form.set("scope", "library");
      const response = await fetch("/api/vault/documents", { method: "POST", body: form, cache: "no-store" });
      if (!response.ok) throw new Error(await errorMessage(response, "Não foi possível enviar o arquivo."));
      const { document } = await response.json() as { document: { id: string; name: string; status: string } };
      onUploaded({ id: document.id, name: document.name, status: document.status, caseName: null });
      await choose(document.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar o arquivo.");
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const controls = (
    <>
      <input ref={fileRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" tabIndex={-1}
        onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <Button type="button" variant={current ? "outline" : "default"} disabled={Boolean(busy)} onClick={() => fileRef.current?.click()}>
        {busy === "upload" ? <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <UploadSimpleIcon aria-hidden="true" />}
        {current ? "Trocar por outro .docx" : "Enviar .docx"}
      </Button>
      <label htmlFor={selectId} className="sr-only">Escolher do Cofre</label>
      <select id={selectId} value="" disabled={Boolean(busy) || candidates.length === 0}
        onChange={(event) => { if (event.target.value) void choose(event.target.value); }}
        className="h-11 min-w-0 max-w-full flex-1 bg-background text-[13.5px] md:h-[34px] md:max-w-72">
        <option value="">{candidates.length ? "Ou escolher do Cofre" : "Nenhum .docx no Cofre"}</option>
        {candidates.filter((item) => item.id !== current?.documentId).map((item) => (
          <option key={item.id} value={item.id}>{item.caseName ? `${item.name} · ${item.caseName}` : item.name}</option>
        ))}
      </select>
      {busy === "save" && <span role="status" className="text-[13px] text-muted-foreground">Salvando…</span>}
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      {current ? (
        <>
          <div className="flex min-h-11 items-center gap-3 rounded-xl border border-border bg-card px-4 py-2">
            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-baseline md:gap-2.5">
              <span className="truncate text-sm font-medium">{current.name}</span>
              <span className="text-[12.5px] text-muted-foreground md:text-[13.5px]">{statusLabel[current.status] ?? current.status}</span>
            </div>
            <Button type="button" variant="ghost" disabled={Boolean(busy)} onClick={() => void choose(null)}>Remover</Button>
          </div>
          {current.warnings && current.warnings.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl border border-border bg-pane px-3.5 py-2.5 text-[12.5px] text-warning-ink">
              {current.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">{controls}</div>
        </>
      ) : (
        <EmptyState title="Nenhum timbrado definido"
          actions={controls}>
          Sem um modelo, os documentos saem em Word sem cabeçalho nem rodapé. Envie o .docx do escritório e minutas e documentos da Justisia já saem com o seu timbrado.
        </EmptyState>
      )}
      <InlineError message={error} />
    </div>
  );
}
