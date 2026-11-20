import 'server-only';
import { CapabilityError } from '@/lib/capabilities/errors';

/**
 * z.ai's legal-dxe MCP, the engine that edits a DOCX with tracked changes. It is stateless on its
 * side: the bytes go up on a one-use link, every tool takes the signed file_id, and a save answers
 * with a link to the new file. Lume never shows a file_id to the model: each call uploads the file
 * again after the office check, so a model cannot name another office's file.
 */
const MCP_URL = 'https://api.z.ai/api/mcp-broker/proxy/legal-dxe/mcp';
/** The hosts z.ai answered with on 2026-11-04. A link anywhere else is refused, never fetched. */
const FILE_HOSTS = ['z.ai', 'zhipuai.cn', 'aminer.cn'];
const CALL_TIMEOUT_MS = 120_000;
const TRANSFER_TIMEOUT_MS = 120_000;
const RETRIES = 3;
export const MAX_DOCX_BYTES = 60 * 1024 * 1024;

export const dxeApiKey = () => process.env.ZAI_API_KEY?.trim() || undefined;

/** The engine refused the request; the message says what to fix and goes back to the model. */
export class DxeToolError extends Error {}

type Dependencies = { apiKey: string; fetcher?: typeof fetch; delay?: (ms: number) => Promise<void>; signal?: AbortSignal };
export type DxeOutput = { file_id: string; download_url: string };

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const within = (signal: AbortSignal | undefined, ms: number) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
const unavailable = () => new CapabilityError('RATE_LIMITED', 'O serviço de revisão de Word não respondeu. Tente de novo em instantes.');

function fileUrl(value: unknown) {
  const url = new URL(typeof value === 'string' ? value : 'about:blank');
  const allowed = url.protocol === 'https:' && FILE_HOSTS.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`));
  if (!allowed) throw new CapabilityError('INVALID', 'O serviço de revisão de Word devolveu um endereço não reconhecido.');
  return url.toString();
}

function parseRpc(text: string) {
  const event = /^data:\s*(.*)$/m.exec(text);
  return JSON.parse(event ? event[1]! : text) as { result?: { isError?: boolean; content?: Array<{ text?: string }>; structuredContent?: unknown }; error?: { message?: string } };
}

export async function callDxe(name: string, args: Record<string, unknown>, { apiKey, fetcher = fetch, delay = wait, signal }: Dependencies): Promise<Record<string, unknown>> {
  let response: Response | undefined;
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    if (attempt) await delay(1000 * 2 ** (attempt - 1));
    try {
      response = await fetcher(MCP_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
        signal: within(signal, CALL_TIMEOUT_MS),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      response = undefined;
      continue;
    }
    // z.ai answers a rate limit with 500 as well as 429.
    if (response.status !== 429 && response.status < 500) break;
  }
  if (!response?.ok) throw unavailable();
  const rpc = parseRpc(await response.text());
  const text = rpc.result?.content?.map(part => part.text ?? '').join('') ?? '';
  if (rpc.error || rpc.result?.isError) throw new DxeToolError((rpc.error?.message ?? text).replace(/^Error executing tool \w+:\s*/, ''));
  if (rpc.result?.structuredContent && typeof rpc.result.structuredContent === 'object') return rpc.result.structuredContent as Record<string, unknown>;
  return JSON.parse(text) as Record<string, unknown>;
}

/** Sends the bytes under a fixed name: the file's own name stays in the office. */
export async function uploadToDxe(bytes: Uint8Array, dependencies: Dependencies): Promise<string> {
  const { fetcher = fetch, signal } = dependencies;
  const { upload_url: uploadUrl } = await callDxe('dxe_upload', { filename: 'documento.docx' }, dependencies);
  const form = new FormData();
  form.set('file', new Blob([Uint8Array.from(bytes)]), 'documento.docx');
  const response = await fetcher(fileUrl(uploadUrl), { method: 'POST', body: form, redirect: 'error', signal: within(signal, TRANSFER_TIMEOUT_MS) }).catch(error => {
    if (signal?.aborted) throw error;
    throw unavailable();
  });
  if (!response.ok) throw unavailable();
  const { file_id: fileId } = await response.json() as { file_id?: unknown };
  if (typeof fileId !== 'string' || !fileId) throw unavailable();
  return fileId;
}

export async function downloadFromDxe(output: unknown, { fetcher = fetch, signal }: Dependencies): Promise<Buffer> {
  const response = await fetcher(fileUrl((output as DxeOutput | undefined)?.download_url), { redirect: 'error', signal: within(signal, TRANSFER_TIMEOUT_MS) }).catch(error => {
    if (signal?.aborted) throw error;
    throw unavailable();
  });
  if (!response.ok) throw unavailable();
  const bytes = Buffer.from(await response.arrayBuffer());
  // Every DOCX is a ZIP: anything else is an error page, and it never reaches the Vault as a document.
  if (bytes.length > MAX_DOCX_BYTES || bytes.subarray(0, 2).toString('latin1') !== 'PK') throw unavailable();
  return bytes;
}
