import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { database, withTransaction } from '@/lib/database';
import { type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { documentTransaction, createPrivateDocument } from '@/lib/documents/service';
import { createPage } from '@/lib/case-pages/service';
import { caseAccess } from '@/lib/collaboration/access';
import { documentHref } from '@k5/contracts/document-ref';
import { getCalculation } from './service';
import { calculationMarkdown } from './export';
import { authorizeCalc } from './imports';
import * as contract from './journey-contracts';

export async function listDrafts(context: WorkspaceContext) {
  await authorizeCalc(context);
  return contract.draftList.parse({ items: await database.prepare('SELECT id,title,kind,revision,updated_at AS "updatedAt" FROM legal_calculation_draft WHERE office_id=? AND user_id=? ORDER BY updated_at DESC,id LIMIT 100').all(context.officeId, context.userId) });
}
export async function getDraft(context: WorkspaceContext, id: string) {
  await authorizeCalc(context);
  const row = await database.prepare('SELECT id,title,kind,revision,snapshot,updated_at AS "updatedAt" FROM legal_calculation_draft WHERE office_id=? AND user_id=? AND id=?').get(context.officeId, context.userId, z.uuid().parse(id));
  if (!row) throw new CapabilityError('NOT_FOUND', 'Rascunho não encontrado.');
  return contract.draft.parse(row);
}
export async function saveDraft(context: WorkspaceContext, raw: z.input<typeof contract.draftInput>) {
  await authorizeCalc(context);
  const input = contract.draftInput.parse(raw);
  return withTransaction(async tx => {
    await authorizeCalc(context, tx);
    const id = input.id ?? randomUUID();
    if (input.id) {
      const changed = await tx.prepare('UPDATE legal_calculation_draft SET title=?,snapshot=?::jsonb,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND office_id=? AND user_id=? AND kind=? AND revision=?').run(input.title, JSON.stringify(input.snapshot), id, context.officeId, context.userId, input.kind, input.expectedRevision);
      if (!changed.changes) throw new CapabilityError('CONFLICT', 'O rascunho mudou. Reabra a versão atual antes de salvar.');
    } else {
      if (input.expectedRevision !== 0) throw new CapabilityError('CONFLICT', 'Rascunho novo deve começar na revisão zero.');
      await tx.prepare('INSERT INTO legal_calculation_draft(id,office_id,user_id,title,kind,revision,snapshot) VALUES(?,?,?,?,?,1,?::jsonb)').run(id, context.officeId, context.userId, input.title, input.kind, JSON.stringify(input.snapshot));
    }
    return contract.draft.parse(await tx.prepare('SELECT id,title,kind,revision,snapshot,updated_at AS "updatedAt" FROM legal_calculation_draft WHERE id=?').get(id));
  });
}
export async function createCalculationDocument(context: WorkspaceContext, raw: z.input<typeof contract.documentInput>) {
  await authorizeCalc(context);
  const input = contract.documentInput.parse(raw), hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return documentTransaction(context, async tx => {
    const scope = { ...context, contentTransaction: tx };
    await authorizeCalc(scope, tx);
    // Serialize only the same person's idempotency key; ACL gate is already held by documentTransaction.
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))').get(`calc-document:${context.officeId}:${context.userId}:${input.idempotencyKey}`);
    const value = await getCalculation(scope, { id: input.id, version: input.version });
    if (input.destination === 'case') await caseAccess(context.userId, input.caseId!, tx);
    const previous = await tx.prepare('SELECT input_hash,destination FROM legal_calculation_document WHERE office_id=? AND user_id=? AND operation_key=?').get(context.officeId, context.userId, input.idempotencyKey);
    if (previous) {
      if (previous.input_hash !== hash) throw new CapabilityError('CONFLICT', 'Esta tentativa já foi usada para outro documento.');
      return contract.linkedDocument.parse(previous.destination);
    }
    const title = `${value.title} · versão ${value.version}`, content = calculationMarkdown(value);
    const document = input.destination === 'private'
      ? { kind: 'artifact' as const, id: (await createPrivateDocument(scope, { title, content, refs: [{ kind: 'calculation', id: value.id, version: value.version }] })).id, version: 1 }
      : { kind: 'case-page' as const, ...(await createPage(scope, { caseId: input.caseId!, folderId: null, title, content })).page };
    const destination = contract.linkedDocument.parse({ ...document, href: documentHref(document), calculationId: value.id, calculationVersion: value.version });
    await tx.prepare('INSERT INTO legal_calculation_document(id,office_id,user_id,calculation_id,calculation_version,operation_key,input_hash,destination) VALUES(?,?,?,?,?,?,?,?::jsonb)').run(randomUUID(), context.officeId, context.userId, value.id, value.version, input.idempotencyKey, hash, JSON.stringify(destination));
    return destination;
  });
}
