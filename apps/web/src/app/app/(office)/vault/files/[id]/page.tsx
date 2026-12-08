import { officePage } from '@/components/lume/canvas-leaf';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeftIcon } from '@/components/ui/icons';
import { viewTitle } from '@/components/canvas/canvas-page';
import { buttonVariants } from '@/components/ui/button';
import { VaultDocxViewer } from '@/components/vault-docx-viewer';
import { VaultFileChunks } from '@/components/vault-file-chunks';
import { VaultPdfViewer } from '@/components/vault-pdf-viewer';
import { requireWorkspace } from '@/lib/session';
import { workspaceContext } from '@/lib/application/context';
import { documentAccess } from '@/lib/collaboration/access';
import { findVaultDocument, getDocumentChunks } from '@/lib/vault';
import { database } from '@/lib/database';
import { auditActorKind } from '@/lib/office-audit/capabilities';
import { listActivity } from '@/lib/office-audit/query';
import { recordAuditLater } from '@/lib/office-audit/record';
import { officeHref } from '@/lib/office-routes';

export const metadata = { title: 'Arquivo do Cofre' };
const INITIAL_CHUNK_LIMIT = 30;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const historyTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

async function VaultFilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = workspaceContext(await requireWorkspace());
  const access = await documentAccess(context, id);
  const file = await findVaultDocument(access.officeId, id, context.userId);
  if (!file) notFound();
  const isPdf = file.mimeType === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const isDocx = !isPdf && (file.mimeType === DOCX_MIME || file.name.toLowerCase().endsWith('.docx'));
  const hasNativeViewer = isPdf || isDocx;
  const fetchedChunks = file.status === 'ready'
    ? await getDocumentChunks(access.officeId, context.userId, [id], undefined, { limit: INITIAL_CHUNK_LIMIT + 1, offset: 0 })
    : [];
  const hasMoreChunks = fetchedChunks.length > INITIAL_CHUNK_LIMIT;
  const chunks = hasMoreChunks ? fetchedChunks.slice(0, INITIAL_CHUNK_LIMIT) : fetchedChunks;
  // Opening is recorded once per session and document; the history is the owner's trail, not an associate's.
  await recordAuditLater(database, { officeId: access.officeId, action: 'vault.document_opened', actorKind: auditActorKind(access), actorUserId: context.userId,
    sessionId: context.sessionId ?? null, oncePerSession: true, resource: { kind: 'document', id, label: file.name, caseId: file.caseId ?? null } });
  const history = access.caseScope ? null : await listActivity(access.officeId, { resource: { kind: 'document', id }, limit: 10 });
  const folder = file.folderId ? `?folder=${encodeURIComponent(file.folderId)}` : '';
  const back = file.caseId ? `/app/vault/cases/${encodeURIComponent(file.caseId)}${folder}` : '/app/vault/library';

  const extractedSection = file.status === 'failed'
    ? <p role="alert" className="text-sm text-destructive">{file.errorMessage ?? 'Não foi possível processar este arquivo.'}</p>
    : file.status !== 'ready'
      ? <p role="status" className="text-sm text-muted-foreground">Arquivo em processamento. O original está disponível para consulta e download.</p>
      : <div className="grid gap-6">
        {chunks.length ? <>
          {chunks.map(chunk => <div key={chunk.id}><p className="mb-2 text-xs text-muted-foreground">{chunk.sourceLabel}</p><p className="font-serif whitespace-pre-wrap text-sm leading-7 [overflow-wrap:anywhere]">{chunk.content}</p></div>)}
          {hasMoreChunks && <VaultFileChunks documentId={id} initialOffset={chunks.length} pageSize={INITIAL_CHUNK_LIMIT} />}
        </> : <p className="text-sm text-muted-foreground">Este arquivo não possui texto extraído. Consulte o original.</p>}
      </div>;

  return (
    <article className={hasNativeViewer ? 'mx-auto w-full max-w-[1160px] px-4 py-5 md:px-8 md:py-7' : 'mx-auto w-full max-w-4xl px-5 py-6 md:px-10 md:py-10'}>
      <Link href={back} className="inline-flex min-h-9 items-center gap-1.5 text-[13.5px] text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11">
        <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
        <span>{file.caseName ?? 'Biblioteca'}</span>
      </Link>
      {isPdf ? (
        <>
          <h1 className="mt-1 mb-4 font-heading text-[22px] leading-tight font-normal tracking-[-0.02em] break-words md:text-[28px]">{file.name}</h1>
          <VaultPdfViewer
            documentId={id}
            title={file.name}
            status={file.status}
            errorMessage={file.errorMessage}
            extractedText={extractedSection}
          />
        </>
      ) : isDocx ? (
        <>
          <h1 className="mt-1 mb-4 font-heading text-[22px] leading-tight font-normal tracking-[-0.02em] break-words md:text-[28px]">{file.name}</h1>
          <VaultDocxViewer
            documentId={id}
            title={file.name}
            status={file.status}
            errorMessage={file.errorMessage}
            extractedText={extractedSection}
          />
        </>
      ) : (
        <>
          <h1 className={`${viewTitle} mt-3 break-words`}>{file.name}</h1>
          <a href={`/api/vault/documents/${encodeURIComponent(id)}/download`} download className={buttonVariants({ className: 'my-5' })}>Baixar original</a>
          <section aria-label="Texto extraído do arquivo" className="grid gap-6 border-t pt-6">
            <h2 className="text-sm font-medium">Texto extraído</h2>
            {extractedSection}
          </section>
        </>
      )}
      {history && history.entries.length > 0 && <section aria-labelledby="document-history" className="mt-8 grid gap-2 border-t pt-6">
        <h2 id="document-history" className="text-sm font-medium">Histórico deste documento</h2>
        <ol className="grid gap-1.5">
          {history.entries.map(entry => <li key={entry.id} className="flex items-baseline justify-between gap-4 text-[13.5px]">
            <span className="min-w-0">{entry.actor} {entry.line}</span>
            <time dateTime={entry.occurredAt} className="shrink-0 font-mono text-[12.5px] text-muted-foreground">{historyTime.format(new Date(entry.occurredAt))}</time>
          </li>)}
        </ol>
        <Link href={officeHref('activity', { categoria: 'conteudo' })} className="inline-flex min-h-11 items-center justify-self-start text-[13px] text-muted-foreground underline underline-offset-4 md:min-h-8">Ver toda a atividade</Link>
      </section>}
    </article>
  );
}

export default officePage('/app/vault/files/[id]', VaultFilePage);
