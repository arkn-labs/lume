'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { ClientWork } from '@/lib/client-portal/work-contracts';
import { ClosedScreen, SignedScreen, SignFailure, SignLoading, signedState } from '@/components/sign/sign-outcome';
import { SigningRoom } from '@/components/sign/signing-room';
import { jsonInit, signJsonCall, SignRequestError, signSourceCall } from '@/components/sign/sign-api';
import type { SignActionResult, SignerAction } from '@/components/sign/fields';
import { toSignIn } from './client';

type Envelope = NonNullable<ClientWork['envelopes']>[number];

const fieldDto = z.object({
  id: z.string(), type: z.enum(['signature', 'initials', 'date', 'text', 'number', 'dropdown', 'checkbox', 'radio', 'name', 'cpf_cnpj', 'oab']),
  page: z.number(), x: z.number(), y: z.number(), width: z.number(), height: z.number(), required: z.boolean(),
  value: z.string().nullable(), checked: z.boolean().nullable(), inputMethod: z.enum(['typed', 'drawn']).nullable(),
});
/** `getPortalSignEnvelope` (`src/lib/sign/portal.ts`). */
const envelopeDetail = z.object({
  id: z.string(), title: z.string(), status: z.string(), expiresAt: z.string().nullable(), completedAt: z.string().nullable(),
  source: z.object({ filename: z.string(), sha256: z.string(), pages: z.number() }),
  signer: z.object({ name: z.string(), status: z.string(), signedAt: z.string().nullable() }).nullable(),
  canSign: z.boolean(), consent: z.string(), fields: z.array(fieldDto),
});
/** `pastDeadline` is read when the answer arrives: the worker marks an envelope expired some minutes later. */
type Detail = z.infer<typeof envelopeDetail> & { pastDeadline: boolean };

const actionResult = z.object({ id: z.string(), status: z.string(), signerStatus: z.string() });

/**
 * An envelope sent to this portal client: the signing room while it is their turn, then the record.
 * It reads again when the tab comes back and, while the PDF is being sealed, every 8 seconds.
 */
export function EnvelopeView({ base, item, reload, headingRef }: { base: string; item: Envelope; reload: () => void; headingRef: React.Ref<HTMLHeadingElement> }) {
  const url = `${base}/envelopes/${encodeURIComponent(item.id)}`;
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [justSigned, setJustSigned] = useState(false);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void signJsonCall(url, { signal: controller.signal })
      .then(body => {
        const parsed = envelopeDetail.parse(body);
        setDetail({ ...parsed, pastDeadline: Boolean(parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) });
        setError('');
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        if (cause instanceof SignRequestError && cause.status === 401) { toSignIn(); return; }
        setError(cause instanceof Error && !(cause instanceof z.ZodError) ? cause.message : 'Não foi possível abrir o documento.');
      });
    return () => controller.abort();
  }, [url, revision]);

  // The seal finishes on the server; the record catches up when the person returns to the tab.
  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
  }, [refresh]);
  const sealing = detail?.status === 'finalizing';
  useEffect(() => {
    if (!sealing) return;
    let ticks = 0;
    const timer = window.setInterval(() => { ticks += 1; if (ticks > 75) window.clearInterval(timer); else if (document.visibilityState === 'visible') refresh(); }, 8_000);
    return () => window.clearInterval(timer);
  }, [sealing, refresh]);
  useEffect(() => { if (justSigned) doneHeading.current?.focus(); }, [justSigned]);

  const loadSource = useCallback(async (signal: AbortSignal) => {
    const { bytes } = await signSourceCall(`${url}/downloads/source?inline=1`, { signal });
    return { bytes, sha256: detail?.source.sha256 ?? null };
  }, [url, detail?.source.sha256]);
  const act = useCallback(async (action: SignerAction): Promise<SignActionResult> => actionResult.parse(await signJsonCall(url, jsonInit(action))), [url]);
  const onRefusal = useCallback((refusal: SignRequestError) => {
    if (refusal.status === 401) { toSignIn(); return true; }
    if (['SIGN_ENVELOPE_EXPIRED', 'SIGN_ENVELOPE_STATE', 'SIGN_LINK_CLOSED', 'SIGN_ENVELOPE_NOT_FOUND'].includes(refusal.code)) { refresh(); reload(); return true; }
    return false;
  }, [refresh, reload]);

  if (error && !detail) return <SignFailure message={error} onRetry={refresh} />;
  if (!detail) return <SignLoading />;

  const signer = detail.signer;
  const signed = signer?.status === 'signed' || detail.status === 'finalizing' || detail.status === 'completed';
  if (signed) {
    return <SignedScreen title={detail.title} state={signedState(detail.status)} signedAt={signer?.signedAt}
      headingRef={justSigned ? doneHeading : headingRef} emailNote
      downloads={detail.status === 'completed' ? { signed: `${url}/downloads/signed`, certificate: `${url}/downloads/recipient-certificate` } : null} />;
  }
  if (detail.status === 'declined') return <ClosedScreen kind="declined" title={detail.title} headingRef={headingRef} />;
  if (detail.status === 'expired' || (detail.pastDeadline && !detail.canSign)) return <ClosedScreen kind="expired" title={detail.title} headingRef={headingRef} />;
  if (detail.status === 'voided') return <ClosedScreen kind="voided" title={detail.title} headingRef={headingRef} />;
  if (!detail.canSign || !signer) return <ClosedScreen kind="waiting-turn" title={detail.title} headingRef={headingRef} />;

  return <SigningRoom key={detail.id} title={detail.title} signerName={signer.name} fields={detail.fields} consent={detail.consent}
    expiresAt={detail.expiresAt} loadSource={loadSource} act={act} headingRef={headingRef} onRefusal={onRefusal}
    onResult={() => { setJustSigned(true); refresh(); reload(); }} />;
}
