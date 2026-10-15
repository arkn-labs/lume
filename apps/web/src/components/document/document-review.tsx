"use client";

import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HumanChecklist } from './human-checklist';
import type { CitationReview } from '@/lib/citations/verdict';

export type StoredCitations = { review: (CitationReview & { artifactVersion: number }) | null; version: number };
export type ArtifactReference = { id?: string; sourceLabel?: string; label?: string; locator?: string; excerpt?: string };
export type ValidationIssue = string | { title?: string; reason?: string; details?: string; message?: string; text?: string };

export function DocumentReview({ artifactId, version, dirty, references, rechecking, onRecheck, onPendingChange }: {
  artifactId: string; version: number; dirty: boolean; references: ArtifactReference[];
  rechecking: boolean; onRecheck: () => void; onPendingChange: (count: number) => void;
}) {
  return <div className="min-h-0 flex-1 overflow-y-auto p-5 md:p-8">
    <div className="mb-5 flex items-center justify-between gap-3">
      <h2 className="font-medium">Revisão</h2>
      <Button type="button" size="sm" variant="outline" className="min-h-11 md:min-h-8" disabled={dirty || rechecking} onClick={onRecheck}>
        {rechecking && <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Conferir de novo
      </Button>
    </div>
    <HumanChecklist key={`${artifactId}:${version}`} artifactId={artifactId} version={version} dirty={dirty} refresh={rechecking} references={references} onPendingChange={onPendingChange} />
  </div>;
}
