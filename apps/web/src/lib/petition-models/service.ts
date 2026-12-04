import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Transaction } from '@/lib/database';
import { assertCapabilityAllowed, type WorkspaceContext } from '@/lib/application/context';
import { CapabilityError } from '@/lib/capabilities/errors';
import { caseAccess } from '@/lib/collaboration/access';
import { artifactPolicy, assertPolicyAccess, combinePolicy, contentDigest, parsePolicy, personPolicy, type ContentPolicy } from '@/lib/content-policy';
import { createPrivateDocument, documentTransaction } from '@/lib/documents/service';
import { petitionCatalog } from './catalog';
import {
  createModelSchema, instantiateModelSchema, listModelsSchema, modelSchema, modelSummarySchema,
  readModelSchema, updateModelSchema, type InstanceResult, type ModelsList, type PetitionModel,
} from './contracts';

const unavailable = () => new CapabilityError('NOT_FOUND', 'Modelo não encontrado ou acesso removido.');
const cursorSchema = z.object({ title: z.string().max(200), kind: z.enum(['base', 'own']), id: z.string().min(1).max(128) });

async function inLibrary<T>(context: WorkspaceContext, action: (tx: Transaction) => Promise<T>) {
  return documentTransaction(context, async tx => {
    if (context.caseScope) throw new CapabilityError('FORBIDDEN', 'A biblioteca de modelos é pessoal. Abra seu escritório para acessá-la.');
    await assertCapabilityAllowed(context, 'k5_artifacts_get', tx);
    return action(tx);
  });
}

type StoredModel = PetitionModel & { content_policy: unknown };
async function read(context: WorkspaceContext, raw: unknown, tx: Transaction): Promise<{ model: PetitionModel; policy: ContentPolicy }> {
  const ref = readModelSchema.parse(raw);
  if (ref.kind === 'base') {
    const model = petitionCatalog.find(item => item.id === ref.id && (ref.version === undefined || item.version === ref.version));
    if (!model) throw unavailable();
    return { model: { ...model }, policy: personPolicy(model.title, model.content) };
  }
  const row = await tx.prepare(`SELECT m.id,'own' AS kind,v.version,v.title,v.description,v.area,v.category,v.content,v.content_policy
    FROM petition_model m JOIN petition_model_version v ON v.model_id=m.id AND v.version=COALESCE(?::integer,m.version)
    WHERE m.id=? AND m.office_id=? AND m.user_id=?`)
    .get<StoredModel>(ref.version ?? null, ref.id, context.officeId, context.userId);
  if (!row) throw unavailable();
  const model = modelSchema.parse(row);
  const policy = parsePolicy(row.content_policy, contentDigest(model.title, model.content));
  await assertPolicyAccess(context.userId, policy, tx);
  return { model, policy };
}

export async function getPetitionModel(context: WorkspaceContext, raw: unknown) {
  return inLibrary(context, async tx => ({ model: (await read(context, raw, tx)).model }));
}

const petitionCatalogSummaryJson = JSON.stringify(
  petitionCatalog.map(({ id, kind, version, title, description, area, category }) => ({ id, kind, version, title, description, area, category })),
);

export async function listPetitionModels(context: WorkspaceContext, raw: unknown): Promise<ModelsList> {
  const input = listModelsSchema.parse(raw);
  let cursor: z.infer<typeof cursorSchema> | undefined;
  if (input.cursor) {
    try { cursor = cursorSchema.parse(JSON.parse(input.cursor)); }
    catch { throw new CapabilityError('INVALID', 'A continuação da busca é inválida. Faça uma nova busca.'); }
  }
  return inLibrary(context, async tx => {
    const clauses = ["position(lower(?) in lower(title || ' ' || description))>0"];
    const params: unknown[] = [petitionCatalogSummaryJson, context.officeId, context.userId, input.query];
    if (input.source !== 'all') { clauses.push('kind=?'); params.push(input.source); }
    if (input.area) { clauses.push('area=?'); params.push(input.area); }
    if (input.category) { clauses.push('category=?'); params.push(input.category); }
    if (cursor) {
      clauses.push('(sort_title COLLATE "C",kind COLLATE "C",id COLLATE "C") > (?::text COLLATE "C",?::text COLLATE "C",?::text COLLATE "C")');
      params.push(cursor.title, cursor.kind, cursor.id);
    }
    const rows = await tx.prepare(`WITH models AS (
      SELECT id,kind,version,title,description,area,category FROM jsonb_to_recordset(?::jsonb)
        AS b(id text,kind text,version integer,title text,description text,area text,category text)
      UNION ALL SELECT m.id,'own',v.version,v.title,v.description,v.area,v.category
        FROM petition_model m JOIN petition_model_version v ON v.model_id=m.id AND v.version=m.version
        WHERE m.office_id=? AND m.user_id=?
    ), ordered AS (SELECT *,lower(title) AS sort_title FROM models)
    SELECT * FROM ordered WHERE ${clauses.join(' AND ')}
    ORDER BY sort_title COLLATE "C",kind COLLATE "C",id COLLATE "C" LIMIT ?`)
      .all<z.infer<typeof modelSummarySchema> & { sort_title: string }>(...params, input.limit + 1);
    const visible = rows.slice(0, input.limit);
    const last = visible.at(-1);
    return {
      items: visible.map(row => modelSummarySchema.parse(row)),
      nextCursor: rows.length > input.limit && last ? JSON.stringify({ title: last.sort_title, kind: last.kind, id: last.id }) : null,
    };
  });
}

async function insertVersion(tx: Transaction, model: PetitionModel, policy: ContentPolicy) {
  await tx.prepare(`INSERT INTO petition_model_version(model_id,version,title,description,area,category,content,content_policy)
    VALUES(?,?,?,?,?,?,?,?::jsonb)`)
    .run(model.id, model.version, model.title, model.description, model.area, model.category, model.content, JSON.stringify(policy));
}

export async function createPetitionModel(context: WorkspaceContext, raw: unknown) {
  const input = createModelSchema.parse(raw);
  return inLibrary(context, async tx => {
    const source = input.kind === 'copy' ? await read(context, input.source, tx) : null;
    const text = source ? { ...source.model, title: `${source.model.title.slice(0, 191)} (cópia)` } : input;
    const model = modelSchema.parse({ ...text, id: randomUUID(), kind: 'own', version: 1 });
    const policy = source ? combinePolicy(model.title, model.content, [source.policy], source.policy.origin) : personPolicy(model.title, model.content);
    await tx.prepare('INSERT INTO petition_model(id,office_id,user_id) VALUES(?,?,?)').run(model.id, context.officeId, context.userId);
    await insertVersion(tx, model, policy);
    return { model };
  });
}

export async function updatePetitionModel(context: WorkspaceContext, id: string, raw: unknown) {
  const input = updateModelSchema.parse(raw);
  return inLibrary(context, async tx => {
    const current = await tx.prepare('SELECT version FROM petition_model WHERE id=? AND office_id=? AND user_id=? FOR UPDATE')
      .get<{ version: number }>(id, context.officeId, context.userId);
    if (!current) throw unavailable();
    if (current.version !== input.version) throw new CapabilityError('CONFLICT', 'O modelo mudou. Seu texto foi preservado. Reabra o modelo antes de salvar.');
    const source = await read(context, { kind: 'own', id, version: current.version }, tx);
    const model = modelSchema.parse({ ...input, kind: 'own', id, version: current.version + 1 });
    const policy = combinePolicy(model.title, model.content, [source.policy], source.policy.origin);
    await insertVersion(tx, model, policy);
    await tx.prepare('UPDATE petition_model SET version=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(model.version, id);
    return { model };
  });
}

export async function instantiatePetitionModel(context: WorkspaceContext, raw: unknown): Promise<InstanceResult> {
  const input = instantiateModelSchema.parse(raw);
  const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return inLibrary(context, async tx => {
    await tx.prepare('SELECT pg_advisory_xact_lock(hashtextextended(?,0))')
      .get(`petition-instance:${JSON.stringify([context.officeId, context.userId, input.requestKey])}`);
    const prior = await tx.prepare('SELECT input_hash,artifact_id FROM petition_model_instance WHERE office_id=? AND user_id=? AND request_key=?')
      .get<{ input_hash: string; artifact_id: string | null }>(context.officeId, context.userId, input.requestKey);
    if (prior) {
      if (prior.input_hash !== hash) throw new CapabilityError('CONFLICT', 'Esta solicitação já foi usada para outro documento.');
      if (!prior.artifact_id) throw new CapabilityError('NOT_FOUND', 'O documento criado por esta solicitação foi excluído.');
      await assertPolicyAccess(context.userId, await artifactPolicy(context, prior.artifact_id, tx), tx);
      return instanceResult(prior.artifact_id);
    }
    const { model, policy } = await read(context, input.model, tx);
    const sources = [policy];
    if (input.caseId) {
      await caseAccess(context.userId, input.caseId, tx);
      const scoped = personPolicy('', '');
      scoped.guards = [{ kind: 'case', id: input.caseId }];
      sources.push(scoped);
    }
    const artifact = await createPrivateDocument({ ...context, contentTransaction: tx }, {
      title: input.title ?? model.title, content: model.content, kind: 'document', sources,
    });
    await tx.prepare(`INSERT INTO petition_model_instance(office_id,user_id,request_key,input_hash,model_kind,model_id,model_version,artifact_id)
      VALUES(?,?,?,?,?,?,?,?)`).run(context.officeId, context.userId, input.requestKey, hash, model.kind, model.id, model.version, artifact.id);
    return instanceResult(artifact.id);
  });
}

function instanceResult(id: string): InstanceResult {
  return { document: { kind: 'artifact', id }, href: `/app/documents/${encodeURIComponent(id)}` };
}
