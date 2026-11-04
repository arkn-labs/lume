import { caseTaskFields, type CaseTask } from '@k5/contracts/case-task';
import type { VaultCase, VaultFile } from '@k5/contracts/vault-case';
import { apiJson } from './api';

/** The office's cases in the Cofre, newest first, as the web lists them. */
export async function listCases() {
  const body = await apiJson<{ cases: VaultCase[] }>('/api/vault/cases');
  return body.cases;
}

const casePath = (caseId: string) => `/api/cases/${encodeURIComponent(caseId)}`;

/** The case's shared tasks, as the web's Prazos and Tarefas read them. */
export async function listCaseTasks(caseId: string) {
  const body = await apiJson<{ tasks: CaseTask[] }>(`${casePath(caseId)}/tasks`);
  return body.tasks;
}

/** Marks a shared task done, or open again, against the version read, as the web's checkbox does. */
export async function setCaseTaskDone(caseId: string, task: CaseTask, done: boolean) {
  await apiJson(`${casePath(caseId)}/tasks/${encodeURIComponent(task.id)}`, {
    method: 'PUT',
    body: JSON.stringify({ ...caseTaskFields.parse(task), status: done ? 'completed' : 'pending', version: task.version }),
  });
}

/** The newest files of the case (the API sends at most 50 at a time) and how many there are in all. */
export async function listCaseFiles(caseId: string) {
  return apiJson<{ documents: VaultFile[]; total: number }>(`/api/vault/documents?caseId=${encodeURIComponent(caseId)}&limit=50`);
}
