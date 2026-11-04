import type { VaultCase } from '@k5/contracts/vault-case';
import { apiJson } from './api';

/** The office's cases in the Cofre, newest first, as the web lists them. */
export async function listCases() {
  const body = await apiJson<{ cases: VaultCase[] }>('/api/vault/cases');
  return body.cases;
}
