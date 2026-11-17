import type { CaseArtifact } from './documents/artifacts';

/** Where a Lume document of the case lives, in the words of its second line. */
export function artifactPlace(item: Pick<CaseArtifact, 'place' | 'released'>) {
  if (item.place === 'case-page') return 'no caso';
  if (item.place === 'vault') return 'no Cofre';
  return item.released ? 'só você · liberado no caso' : 'só você';
}

/** The fields of a Cofre file the case's list sorts by. */
type EntryFile = { id: string; createdAt: string };

/** One row of the case's Arquivos: a Cofre file or a Lume document. */
export type CaseEntry<F extends EntryFile> = { key: string; at: string } & ({ kind: 'file'; document: F } | { kind: 'artifact'; artifact: CaseArtifact });

/** The case's files and its Lume documents in one list, newest first: a file by when it was sent, a document by its last change. */
export function caseEntries<F extends EntryFile>(files: readonly F[], artifacts: readonly CaseArtifact[]): CaseEntry<F>[] {
  return [
    ...files.map(document => ({ key: `file:${document.id}`, at: document.createdAt, kind: 'file' as const, document })),
    ...artifacts.map(artifact => ({ key: `${artifact.place}:${artifact.id}`, at: artifact.updatedAt, kind: 'artifact' as const, artifact })),
  ].sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
}
