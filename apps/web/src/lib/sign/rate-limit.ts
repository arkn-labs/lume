import 'server-only';
import { database } from '@/lib/database';
import { EnvelopeError, sha256 } from './records';

// Usa o armazenamento de limites do Better Auth, com chaves próprias e admissão atômica.
export async function enforceSignRateLimit(bucket: string, subject: string, max: number, periodSeconds: number) {
  const key = `sign:${bucket}:${sha256(subject)}`;
  const row = await database.prepare(`INSERT INTO "rateLimit" (id, "key", count, "lastRequest")
    VALUES (?, ?, 1, floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint)
    ON CONFLICT ("key") DO UPDATE SET
      count=CASE WHEN "rateLimit"."lastRequest" <= EXCLUDED."lastRequest" - ?::bigint THEN 1 ELSE "rateLimit".count+1 END,
      "lastRequest"=CASE WHEN "rateLimit"."lastRequest" <= EXCLUDED."lastRequest" - ?::bigint
        THEN EXCLUDED."lastRequest" ELSE "rateLimit"."lastRequest" END
    WHERE "rateLimit".count < ? OR "rateLimit"."lastRequest" <= EXCLUDED."lastRequest" - ?::bigint
    RETURNING count`).get(key, key, periodSeconds * 1000, periodSeconds * 1000, max, periodSeconds * 1000);
  if (!row) throw new EnvelopeError('SIGN_RATE_LIMITED', 429, 'Muitas solicitações. Aguarde e tente novamente.');
}

export function sweepSignRateLimits() {
  return database.prepare(`DELETE FROM "rateLimit" WHERE "key" IN (
    SELECT "key" FROM "rateLimit" WHERE "key" LIKE 'sign:%'
      AND "lastRequest" < floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 3600000
    ORDER BY "lastRequest" LIMIT 1000
  ) AND "lastRequest" < floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint - 3600000`).run();
}
