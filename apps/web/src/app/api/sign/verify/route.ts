import { z } from 'zod';
import { sha256Schema } from '@/lib/sign/contracts';
import { publicSignRoute, requireSignTurnstile, signJson } from '@/lib/sign/http';
import { SignProcessorError } from '@/lib/sign/processor-contract';
import { invalidSignInput } from '@/lib/sign/records';
import { lookupSignedPdfHash, publicVerification, verifyUploadedSignPdf } from '@/lib/sign/verification';
import { limitedFormData, limitedJson } from '@/lib/workspace-api';

const PDF_LIMIT = 10 * 1024 * 1024;
const input = z.strictObject({
  sha256: z.string().trim().toLowerCase().pipe(sha256Schema),
  turnstileToken: z.string().max(2048).optional(),
});

export function POST(request: Request) {
  return publicSignRoute(request, 'verify', async ip => {
    if (request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;')) {
      const form = await limitedFormData(request, PDF_LIMIT + 16_384);
      const pdf = form.get('pdf');
      if (!(pdf instanceof File)) throw invalidSignInput('Envie um arquivo PDF.');
      if (pdf.size > PDF_LIMIT) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
      const token = form.get('turnstileToken');
      await requireSignTurnstile(typeof token === 'string' ? token : undefined, ip, 'sign-verify');
      const { verification, ...lookup } = await verifyUploadedSignPdf(new Uint8Array(await pdf.arrayBuffer()));
      return signJson(publicVerification(lookup, verification));
    }
    const { sha256, turnstileToken } = input.parse(await limitedJson(request, 4096));
    await requireSignTurnstile(turnstileToken, ip, 'sign-verify');
    return signJson(publicVerification(await lookupSignedPdfHash(sha256)));
  });
}
