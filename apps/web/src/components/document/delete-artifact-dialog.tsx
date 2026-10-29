'use client';

import { useRef, useState, type RefObject } from 'react';
import { CircleNotchIcon } from '@/components/ui/icons';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { invalidateWorkspaceData } from '@/lib/query/workspace-query';

/**
 * Asks before deleting a private Lume document for good, then calls the artifact route with the
 * version the person saw. A plain button (not AlertDialogAction) keeps the dialog open while the
 * request runs and while an error is shown; it only closes on success or Cancelar.
 */
export function DeleteArtifactDialog({ artifactId, version, open, onOpenChange, onDeleted, returnFocusTo }: {
  artifactId: string;
  version: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
  /** Opened from a menu or a plain button, there is no AlertDialogTrigger to return focus to. */
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);

  function handleOpenChange(next: boolean) {
    if (deleting) return;
    if (!next) setError('');
    onOpenChange(next);
  }

  async function deleteArtifact() {
    if (inFlight.current) return;
    inFlight.current = true;
    setDeleting(true);
    setError('');
    try {
      const response = await fetch(`/api/artifacts/${encodeURIComponent(artifactId)}`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ version }),
      });
      if (response.status === 409) {
        setError('O documento mudou. Recarregue antes de excluir.');
        return;
      }
      if (!response.ok) {
        setError('Não foi possível excluir o documento. Tente novamente.');
        return;
      }
      invalidateWorkspaceData();
      onDeleted();
    } catch {
      setError('Não foi possível excluir o documento. Tente novamente.');
    } finally {
      inFlight.current = false;
      setDeleting(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent onCloseAutoFocus={returnFocusTo ? (event) => { event.preventDefault(); returnFocusTo.current?.focus(); } : undefined}>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir documento?</AlertDialogTitle>
          <AlertDialogDescription>O documento e todo o histórico de versões, comentários e revisões serão excluídos definitivamente. Cópias salvas no Cofre não são afetadas.</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={deleting} onClick={() => void deleteArtifact()}>
            {deleting && <CircleNotchIcon className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
            {deleting ? 'Excluindo…' : 'Excluir'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
