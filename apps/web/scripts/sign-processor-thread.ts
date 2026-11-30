import { parentPort, workerData } from 'node:worker_threads';
import { z } from 'zod';
import {
  isSignPath, parseSignInput, serializeSignInput, SIGN_INLINE_PDF_LIMIT, SignProcessorError, type SignPath,
  signFinalizeInput, signPaths, signSealIdentityInput, signThumbnailInput, signVerifyWireInput,
} from '../src/lib/sign/processor-contract';
import { createNodeSignProcessor } from '../src/lib/sign/processor-node';

const jobSchema = z.strictObject({
  path: z.custom<SignPath>((value) => typeof value === 'string' && isSignPath(value)),
  body: z.unknown(), deadline: z.number().int(),
});

async function runJob(value: unknown) {
  const { path, body, deadline } = parseSignInput(jobSchema, value);
  const processor = createNodeSignProcessor(deadline);
  switch (path) {
    case signPaths.signFinalize:
      return processor.signFinalize(parseSignInput(signFinalizeInput, body));
    case signPaths.signVerifyPdf: {
      const { source, ...options } = parseSignInput(signVerifyWireInput, body);
      if (source.kind === 'storage') return processor.signVerifyPdf({ ...options, source });
      const bytes = Buffer.from(source.base64, 'base64');
      if (bytes.byteLength > SIGN_INLINE_PDF_LIMIT) throw new SignProcessorError('SIGN_INPUT_TOO_LARGE');
      return processor.signVerifyPdf({ ...options, source: { kind: 'inline', bytes } });
    }
    case signPaths.signSealIdentity:
      parseSignInput(signSealIdentityInput, body);
      return processor.signSealIdentity();
    case signPaths.signThumbnail:
      return processor.signThumbnail(parseSignInput(signThumbnailInput, body));
  }
}

try {
  parentPort?.postMessage(serializeSignInput(await runJob(workerData)));
} catch (error) {
  parentPort?.postMessage({ code: error instanceof SignProcessorError ? error.code : 'SIGN_PROCESSING_FAILED' });
}
