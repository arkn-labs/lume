import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { database, withTransaction } from './database';
import { ownedArtifact, type ArtifactRow, type Owner } from './ai-store';
import { storedCitationReview } from './citations/artifact-review';
import { citationLabel, savedCitationLabel } from '@k5/contracts/citations/labels';
import { CapabilityError } from './capabilities/errors';
import { humanReviewItem, type humanReviewInput, type HumanReviewItem } from './document-human-review-contract';
import { z } from 'zod';

/**
 * The document's review comments: the points the Lume registered, each with its reason, the
 * citations the check found wanting, and the person's own comments. A citation nobody checked yet
 * has no reason to give, so it is not a comment; the Lume flags the ones that need a look.
 */
async function checklist(artifact: ArtifactRow, owner: Owner): Promise<HumanReviewItem[]> {
  const issues = z.array(z.unknown()).parse(JSON.parse(artifact.validation_issues));
  const review = await storedCitationReview(owner, artifact.id);
  const citations = review?.artifactVersion === artifact.version ? review.items.filter(item => item.status !== 'verified' && item.status !== 'unchecked') : [];
  // The key hashes what the item said before comments had quotes, so saved replies keep their item.
  const items = [...citations.map(item => ({ said: { label: item.text, excerpt: item.paragraph, automaticStatus: savedCitationLabel(item), evidence: JSON.stringify(item.source) }, shown: citationLabel(item), citationStatus: item.status, quote: item.text, source: item.source, origin: 'citation' as const })),
    ...issues.map(issue => {
      if (issue && typeof issue === 'object' && 'title' in issue && typeof issue.title === 'string' && 'reason' in issue && typeof issue.reason === 'string')
        return { said: { label: issue.title, excerpt: 'details' in issue && typeof issue.details === 'string' ? issue.details : '', automaticStatus: issue.reason },
          quote: 'quote' in issue && typeof issue.quote === 'string' && issue.quote.trim() ? issue.quote.trim() : null, source: null, origin: 'lume' as const };
      return { said: { label: typeof issue === 'string' ? issue : issue && typeof issue === 'object' && 'message' in issue && typeof issue.message === 'string' ? issue.message : JSON.stringify(issue) ?? 'Pendência de conteúdo', excerpt: '', automaticStatus: 'Pendência registrada pelo agente' }, quote: null, source: null, origin: 'lume' as const };
    })];
  const reviewed = [...new Map(items.map((item) => {
    const { said, quote, source, origin } = item;
    const key = createHash('sha256').update(JSON.stringify(said)).digest('hex');
    return [key, { key, label: said.label, excerpt: said.excerpt, automaticStatus: 'shown' in item ? item.shown : said.automaticStatus, citationStatus: 'citationStatus' in item ? item.citationStatus : null, decision: 'pending' as const, note: '', revision: 0, updatedAt: null,
      source: source ? { title: source.title, url: source.url ?? null } : null, quote, origin, commentId: null }];
  })).values()];
  const own = await database.prepare('SELECT id,quote,body FROM artifact_comment WHERE artifact_id=? AND office_id=? AND user_id=? ORDER BY created_at, id')
    .all<{ id: string; quote: string; body: string }>(artifact.id, owner.officeId, owner.userId);
  return [...reviewed, ...own.map(comment => ({ key: commentKey(comment.id), label: 'Seu comentário', excerpt: '', automaticStatus: comment.body, citationStatus: null, decision: 'pending' as const,
    note: comment.body, revision: 0, updatedAt: null, source: null, quote: comment.quote, origin: 'person' as const, commentId: comment.id }))];
}

/** A person's comment decides through the same rows as the review points, under a key of its own. */
const commentKey = (id: string) => createHash('sha256').update(`comment:${id}`).digest('hex');

/**
 * A reply or a decision follows its comment into later versions, so saving the text keeps them. The
 * latest one up to the version read wins.
 */
const latestDecisions = `SELECT DISTINCT ON (item_key) item_key AS key,decision,note,revision,updated_at AS "updatedAt"
  FROM artifact_human_review WHERE artifact_id=? AND artifact_version<=? AND user_id=? ORDER BY item_key, artifact_version DESC`;

export async function humanChecklist(owner: Owner, artifact: ArtifactRow) {
  const items = await checklist(artifact, owner);
  const saved = await database.prepare(latestDecisions)
    .all<{ key: string; decision: string; note: string; revision: number; updatedAt: string }>(artifact.id, artifact.version, owner.userId);
  // A person's comment is its own request: what it says is what goes to the Lume.
  return { version: artifact.version, items: items.map(item => humanReviewItem.parse({ ...item, ...saved.find(row => row.key === item.key), ...item.origin === 'person' ? { note: item.note } : {} })) };
}

export async function decideHumanReview(owner: Owner, artifact: ArtifactRow, input: z.infer<typeof humanReviewInput>) {
  const items = await checklist(artifact, owner);
  if (input.version !== artifact.version || !items.some(item => item.key === input.itemKey)) throw new CapabilityError('CONFLICT', 'A revisão mudou. Reabra a versão atual.');
  await withTransaction(async tx => {
    const current = await tx.prepare('SELECT version FROM ai_artifact WHERE id=? AND office_id=? AND user_id=? FOR UPDATE').get<{ version: number }>(artifact.id, owner.officeId, owner.userId);
    if (!current || current.version !== input.version) throw new CapabilityError('CONFLICT', 'O documento mudou. Salve e confira a versão atual.');
    const row = await tx.prepare('SELECT revision FROM artifact_human_review WHERE artifact_id=? AND artifact_version<=? AND item_key=? ORDER BY artifact_version DESC LIMIT 1 FOR UPDATE')
      .get<{ revision: number }>(artifact.id, input.version, input.itemKey);
    if ((row?.revision ?? 0) !== input.revision) throw new CapabilityError('CONFLICT', 'Este item foi alterado em outra aba. Atualize a revisão.');
    await tx.prepare(`INSERT INTO artifact_human_review(artifact_id,artifact_version,item_key,decision,note,user_id,revision) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(artifact_id,artifact_version,item_key) DO UPDATE SET decision=excluded.decision,note=excluded.note,user_id=excluded.user_id,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP`)
      .run(artifact.id, input.version, input.itemKey, input.decision, input.note, owner.userId, input.revision + 1);
  });
  const current = await ownedArtifact(database, owner, artifact.id);
  if (!current) throw new CapabilityError('NOT_FOUND', 'Documento não encontrado.');
  return humanChecklist(owner, current);
}

/**
 * The Lume wrote a new version after the person sent replies: the comments it was sent are answered,
 * so they are resolved in that version. Their replies stay readable under Resolvidos.
 */
export async function settleSentReplies(owner: Owner, artifactId: string, version: number) {
  await database.prepare(`INSERT INTO artifact_human_review(artifact_id,artifact_version,item_key,decision,note,user_id,revision)
    SELECT artifact_id, ?, item_key, 'confirmed', note, user_id, revision + 1 FROM (
      SELECT DISTINCT ON (item_key) artifact_id, item_key, decision, note, user_id, revision FROM artifact_human_review
      WHERE artifact_id=? AND artifact_version<? AND user_id=? ORDER BY item_key, artifact_version DESC) latest
    WHERE decision='needs_adjustment'
    ON CONFLICT(artifact_id,artifact_version,item_key) DO NOTHING`).run(version, artifactId, version, owner.userId);
}

const commentInput = { quote: z.string().trim().min(1).max(500), body: z.string().trim().min(1).max(2000) };
export const newArtifactComment = z.object(commentInput);
export const artifactCommentChange = z.object({ body: commentInput.body });

/** The person comments on a passage of their own document. */
export async function addArtifactComment(owner: Owner, artifact: ArtifactRow, input: z.infer<typeof newArtifactComment>) {
  await database.prepare('INSERT INTO artifact_comment(id,artifact_id,office_id,user_id,quote,body) VALUES(?,?,?,?,?,?)')
    .run(randomUUID(), artifact.id, owner.officeId, owner.userId, input.quote, input.body);
  return humanChecklist(owner, artifact);
}

export async function changeArtifactComment(owner: Owner, artifact: ArtifactRow, commentId: string, input: z.infer<typeof artifactCommentChange>) {
  const result = await database.prepare('UPDATE artifact_comment SET body=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND artifact_id=? AND office_id=? AND user_id=?')
    .run(input.body, commentId, artifact.id, owner.officeId, owner.userId);
  if (!result.changes) throw new CapabilityError('NOT_FOUND', 'Comentário não encontrado.');
  return humanChecklist(owner, artifact);
}

/** Deleting a comment also drops what was decided about it. */
export async function deleteArtifactComment(owner: Owner, artifact: ArtifactRow, commentId: string) {
  await withTransaction(async tx => {
    const result = await tx.prepare('DELETE FROM artifact_comment WHERE id=? AND artifact_id=? AND office_id=? AND user_id=?').run(commentId, artifact.id, owner.officeId, owner.userId);
    if (!result.changes) throw new CapabilityError('NOT_FOUND', 'Comentário não encontrado.');
    await tx.prepare('DELETE FROM artifact_human_review WHERE artifact_id=? AND item_key=? AND user_id=?').run(artifact.id, commentKey(commentId), owner.userId);
  });
  return humanChecklist(owner, artifact);
}
