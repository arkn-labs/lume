import { Directory, File, Paths } from 'expo-file-system';
import type { AsaasCharge } from '@k5/contracts/asaas-charges';
import type { ChargeChannel, HonorarioCharge } from '@k5/contracts/honorarios-charges';
import { ApiRequestError, apiJson, sessionEnded, sessionHeaders } from './api';
import type { PickedFile } from './attachments';
import { downloadCaseFile, postFile } from './case-files';
import { SERVER_URL } from './config';

const BOLETO_MAX_BYTES = 10_000_000;
const honorarios = <T>(operation: string, input: object) => apiJson<T>(`/api/honorarios/${operation}`, { method: 'POST', body: JSON.stringify(input) });

/** The installment's direct charge: the PIX key, the instructions, the boleto, the message and the history. */
export const getCharge = (installmentId: string) => honorarios<HonorarioCharge>('charge-get', { installmentId });

export type ChargeDraft = { pixKey: string; instructions: string; boletoDocumentId: string | null; remindersEnabled: boolean };
/** Saves the charge against the version the screen read; a stale version is refused by the server. */
export const prepareCharge = (installmentId: string, version: number, draft: ChargeDraft, idempotencyKey: string) =>
  honorarios<HonorarioCharge>('charge-prepare', { installmentId, version, ...draft, idempotencyKey });
/** Records that the office sent the charge through one channel. */
export const markChargeSent = (installmentId: string, version: number, channel: ChargeChannel, idempotencyKey: string) =>
  honorarios<HonorarioCharge>('charge-sent', { installmentId, version, channel, idempotencyKey });

/** Publishes the charge on the client's portal, or withdraws it, as the web's button does. */
export const setChargeOnPortal = (charge: HonorarioCharge, publish: boolean) => apiJson<{ published: boolean }>('/api/client-portal/manage', {
  method: 'POST',
  body: JSON.stringify({ operation: publish ? 'publish-charge' : 'withdraw-charge', data: { clientId: charge.installment.clientId, installmentId: charge.installment.id, version: charge.version } }),
});

/** The boleto PDF goes to the office's Cofre, as on the web; the charge links it once saved. */
export async function uploadBoleto(file: PickedFile) {
  if (file.mimeType !== 'application/pdf' || (file.size && file.size > BOLETO_MAX_BYTES)) throw new ApiRequestError(413, 'Escolha um boleto em PDF de até 10 MB.');
  const body = await postFile<{ document?: { id: string; name: string } }>('/api/vault/documents', file, { scope: 'library' });
  if (!body.document) throw new ApiRequestError(0, 'Não foi possível anexar o boleto. Confira o arquivo e tente novamente.');
  return { id: body.document.id, name: body.document.name };
}

export const downloadBoleto = (boleto: { id: string; name: string }) => downloadCaseFile(boleto);

/**
 * The charge's PDF for the version on screen, in a cache folder of its own. The server converts it with LibreOffice,
 * which can take longer than the download's 10-second read timeout, so it comes through fetch, with the server's error.
 */
export async function downloadChargePdf(charge: HonorarioCharge) {
  if (!charge.pdfUrl) throw new ApiRequestError(409, 'Salve a cobrança antes de baixar o PDF.');
  let response: Response;
  try {
    response = await fetch(`${SERVER_URL}${charge.pdfUrl}`, { credentials: 'omit', headers: await sessionHeaders() });
  } catch {
    throw new ApiRequestError(0, 'Não foi possível baixar o PDF. Confira a internet e tente novamente.');
  }
  if (response.status === 401) await sessionEnded();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new ApiRequestError(response.status, body?.error ?? 'Não foi possível gerar o PDF.');
  }
  const folder = new Directory(Paths.cache, `cobranca-${charge.installment.id}`);
  folder.create({ idempotent: true, intermediates: true });
  const file = new File(folder, `cobranca-parcela-${charge.installment.number}.pdf`);
  file.create({ overwrite: true });
  file.write(new Uint8Array(await response.arrayBuffer()));
  return file;
}

/** The web's `/api/asaas/charges`: the installment's charge in the office's Asaas account. */
const asaas = (operation: 'get' | 'create' | 'cancel' | 'confirm', data: object) =>
  apiJson<AsaasCharge>('/api/asaas/charges', { method: 'POST', body: JSON.stringify({ operation, data }) });
export const getAsaasCharge = (installmentId: string) => asaas('get', { installmentId });
export const createAsaasCharge = (installmentId: string, dueOn: string, document: string | null, idempotencyKey: string) =>
  asaas('create', { installmentId, dueOn, document, idempotencyKey });
export const moveAsaasCharge = (operation: 'cancel' | 'confirm', installmentId: string, paymentId: string) => asaas(operation, { installmentId, paymentId });
