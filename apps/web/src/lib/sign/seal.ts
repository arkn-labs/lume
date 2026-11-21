
import 'server-only';
import { randomUUID } from 'node:crypto';
import type { Transaction } from '@/lib/database';
import { canonicalJson } from './engine/canonical-json';
import { signSealIdentity, type SignSealIdentityResult } from './processor';
import { sha256 } from './records';

export function signSealConfiguration() {
  const p12 = process.env.SIGN_SEAL_P12_BASE64?.trim() || null;
  const tsaUrl = process.env.SIGN_SEAL_TIMESTAMP_URL?.trim() || null;
  return { external: p12 !== null, hash: sha256(canonicalJson({ p12, tsaUrl })) };
}

export async function pinSignSeal(tx: Transaction) {
  const config = signSealConfiguration();
  if (config.external) return { id: null, hash: config.hash };
  const active = () => tx.prepare('SELECT id FROM sign_seal_identity WHERE retired_at IS NULL').get<{ id: string }>();
  const existing = await active();
  if (existing) return { id: existing.id, hash: config.hash };
  const material = await signSealIdentity();
  const inserted = await tx.prepare(`INSERT INTO sign_seal_identity (id,certificate_pem,encrypted_private_key)
    VALUES (?,?,?) ON CONFLICT DO NOTHING RETURNING id`).get<{ id: string }>(
    randomUUID(), material.certificatePem, material.encryptedPrivateKey);
  const winner = inserted ?? await active();
  if (!winner) throw new Error('Selo de assinatura ativo indisponível.');
  return { id: winner.id, hash: config.hash };
}

export function readPinnedSignSeal(tx: Transaction, id: string) {
  return tx.prepare(`SELECT certificate_pem AS "certificatePem", encrypted_private_key AS "encryptedPrivateKey"
    FROM sign_seal_identity WHERE id=?`).get<SignSealIdentityResult>(id);
}
