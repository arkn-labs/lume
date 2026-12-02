"use client";

import { useMemo, useState } from "react";
import { ArrowsClockwiseIcon, CopyIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { isolatedPage, PAGE_SANDBOX } from "@/lib/page-frame";

/** A page the Lume wrote, running isolated in the canvas, with its code a click away. */
export function PageFrame({ title, html, version }: { title: string; html: string; version: number }) {
  const [view, setView] = useState<"page" | "code">("page");
  const [run, setRun] = useState(0);
  const [copied, setCopied] = useState(false);
  const source = useMemo(() => isolatedPage(html), [html]);

  const download = () => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/html" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: `${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "pagina"}.html` });
    link.click();
    URL.revokeObjectURL(url);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(html);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-medium">{title}</h1>
          <p className="text-xs text-subtle-foreground">Página da Justisia · versão {version} · roda isolada, sem internet</p>
        </div>
        <div role="tablist" aria-label="Modo de exibição" className="flex rounded-md border border-border p-0.5 text-[13px]">
          {(["page", "code"] as const).map((mode) => (
            <button key={mode} role="tab" type="button" aria-selected={view === mode} onClick={() => setView(mode)}
              className={`rounded px-2.5 py-1 ${view === mode ? "bg-muted font-medium" : "text-subtle-foreground hover:text-foreground"}`}>
              {mode === "page" ? "Página" : "Código"}
            </button>
          ))}
        </div>
        {view === "page"
          ? <Hint label="Recarregar a página"><Button variant="ghost" size="icon" aria-label="Recarregar a página" onClick={() => setRun((count) => count + 1)}><ArrowsClockwiseIcon aria-hidden /></Button></Hint>
          : <Hint label={copied ? "Copiado" : "Copiar o código"}><Button variant="ghost" size="icon" aria-label="Copiar o código" onClick={copy}><CopyIcon aria-hidden /></Button></Hint>}
        <Button variant="outline" size="sm" onClick={download}>Baixar HTML</Button>
      </header>
      {view === "page"
        ? <iframe key={`${version}:${run}`} title={title} srcDoc={source} sandbox={PAGE_SANDBOX} referrerPolicy="no-referrer"
            className="min-h-[60dvh] w-full flex-1 border-0 bg-white" />
        : <pre className="min-h-0 flex-1 overflow-auto bg-muted/40 p-4 text-xs leading-5"><code>{html}</code></pre>}
    </div>
  );
}
