"use client";

import { useState } from "react";
import { useLumeWorkspace } from "@/components/lume/workspace-context";
import { NEW_DOCUMENT_TITLE, documentHref } from "@/lib/document-ref";

/**
 * "Novo documento": a blank Justisia document, the kind the agent drafts (letterhead, review and
 * signature, unlike a note), opened in the editor at once. With a case it belongs to that case; with
 * a Cofre folder it then moves there, as an upload does. A failed move leaves it at the Cofre's root
 * and still opens it, with the message left on the screen it came from.
 */
export function useNewDocument({ caseId, folderId, onError }: { caseId?: string; folderId?: string | null; onError: (message: string) => void }) {
  const { navigate } = useLumeWorkspace();
  const [busy, setBusy] = useState(false);
  async function create() {
    if (busy) return;
    setBusy(true); onError("");
    try {
      const response = await fetch("/api/artifacts", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: NEW_DOCUMENT_TITLE, blank: true, ...(caseId ? { caseId } : {}) }) });
      const body = await response.json().catch(() => null) as { artifact?: { id: string }; error?: string } | null;
      if (!response.ok || !body?.artifact) throw new Error(body?.error ?? "Não foi possível criar o documento.");
      const id = body.artifact.id;
      if (folderId) {
        const moved = await fetch("/api/drive/items/move", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "lume-document", id, folderId }) });
        if (!moved.ok) {
          const result = await moved.json().catch(() => null) as { error?: string } | null;
          onError(`O documento foi criado no início do Cofre, fora desta pasta. ${result?.error ?? ""}`.trim());
        }
      }
      await navigate(documentHref({ kind: "artifact", id }));
    } catch (cause) {
      onError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : "Não foi possível conectar. Confira sua conexão.");
    } finally { setBusy(false); }
  }
  return { busy, create };
}
