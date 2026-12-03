import { withSentry } from '@sentry/cloudflare';
import handler from 'vinext/server/fetch-handler';
import { serverOptions } from '../lib/observability/options';
import { database, withPostgres } from '../lib/database';
import { withWhatsAppEnvironment, type WhatsAppEnvironment } from '../lib/whatsapp/environment';
import { withAdsEnvironment } from '../lib/ads/environment';
import { withPersonalChatEnvironment, type PersonalChatEnvironment } from '../lib/personal-chat/environment';
import { createPostgresPool } from '../lib/db/postgres';
import { closePoolWithResponse } from '../lib/db/request';
import { withSecurityHeaders, withSignPagePrivacy } from '../lib/security-headers';
import { dueProcessors } from '../lib/processor-schedule';
import { attachServerTiming, withRequestPerf } from '../lib/observability/perf';
import { captureOperationalError, observeSchedule } from '../lib/observability/report';
import { tutorialVideoResponse } from '../lib/tutorial-video-response';
import { withTrademarkEnvironment } from '../lib/research/trademarks/environment';
import { pendingTrademarkTasks } from '../lib/research/trademarks/worker';
import { drainHonchoDeletions } from '../lib/honcho-memory';
import { withSignBackgroundRunner } from '../lib/sign/background';
import { deliverSignNotices } from '../lib/sign/delivery';
import { drainSignFinalizations, expireSignEnvelopes } from '../lib/sign/finalization';
import { sweepSignRateLimits } from '../lib/sign/rate-limit';
import { drainSignVaultArchives } from '../lib/sign/vault-archive';

export { LumeProcessor, ContainerProxy } from './processors';
export { LumeChatRun } from './chat-runs';
export { LumeTrademarkRun } from './trademark-runs';

type WebEnv = CloudflareEnv & PersonalChatEnvironment & {
  HYPERDRIVE: { connectionString: string };
  PROCESSORS: { getByName(name: string): { run(role: 'documents' | 'judicial'): Promise<void> } };
  PROCESSORS_ENABLED?: string;
};

export * from 'vinext/server/fetch-handler';
export default withSentry<WebEnv>(env => serverOptions('web', env), {
  async scheduled(event: { scheduledTime: number }, env: WebEnv) {
    return observeSchedule('lume-processors-dispatch', async () => {
    const pool = createPostgresPool(env.HYPERDRIVE.connectionString, { max: 2, idleTimeoutMillis: 0 });
    try {
      // Drain any legacy Honcho workspace/session deletions queued by clearMemory or office purge.
      await withPostgres(pool, () => drainHonchoDeletions({ limit: 50 })).catch(error => captureOperationalError(error, 'honcho.drain'));
      const searches = await withPostgres(pool, () => pendingTrademarkTasks());
      await Promise.allSettled(searches.map(id => env.TRADEMARK_RUNS.getByName(id).start(id)));
      await withPostgres(pool, () => expireSignEnvelopes()).catch(error => captureOperationalError(error, 'sign.expire'));
      await withPostgres(pool, () => sweepSignRateLimits()).catch(error => captureOperationalError(error, 'sign.rate-limit.cleanup'));
      const processorsEnabled = env.PROCESSORS_ENABLED === 'true';
      const due = processorsEnabled
        ? await withPostgres(pool, () => dueProcessors(database, event.scheduledTime, Math.floor(event.scheduledTime / 60_000) % 5 === 0))
        : { documents: false, judicial: false };
      const roles = (['documents', 'judicial'] as const).filter(role => due[role]);
      const results = await Promise.allSettled([
        withPostgres(pool, drainSignVaultArchives),
        withPostgres(pool, () => withPersonalChatEnvironment(env, () => deliverSignNotices())).catch(() => {
          captureOperationalError(new Error('Falha na fila de avisos de assinatura.'), 'sign.notice.runner');
        }),
        processorsEnabled && withPostgres(pool, () => withPersonalChatEnvironment(env, drainSignFinalizations)).catch(error => {
          captureOperationalError(error, 'sign.finalization.runner');
          throw error;
        }),
        ...roles.map(async role => {
          try { await env.PROCESSORS.getByName(role).run(role); }
          catch (error) { captureOperationalError(error, 'processors.dispatch', { processor: role }); throw error; }
        }),
      ]);
      if (results.some(result => result.status === 'rejected')) throw new Error('Justisia processor dispatch did not complete.');
    } finally { await pool.end(); }
    });
  },
  async fetch(request: Request, env: CloudflareEnv & WhatsAppEnvironment & PersonalChatEnvironment & { HYPERDRIVE: { connectionString:string }; K5_SERVER_TIMING?: string; NODE_ENV?: string }, ctx: { waitUntil(promise:Promise<unknown>):void }) {
    const { pathname } = new URL(request.url);
    if (/^\/(?:tutorial\/videos\/[a-z0-9-]+\/video|media\/[a-z0-9-]+)\.mp4$/.test(pathname)) return withSecurityHeaders(await tutorialVideoResponse(request, env.ASSETS));
    const pool = createPostgresPool(env.HYPERDRIVE.connectionString, { max:5, idleTimeoutMillis:0 });
    const emitTiming = env.K5_SERVER_TIMING === '1' || env.NODE_ENV !== 'production';
    return withRequestPerf(() => withPostgres(pool, () => withTrademarkEnvironment(env, () => withAdsEnvironment(env, () => withWhatsAppEnvironment(env, () => withPersonalChatEnvironment(env, async () => {
      try {
        const response = await withSignBackgroundRunner(async task => {
          // A resposta pode fechar o pool HTTP antes de a assinatura ou o e-mail terminar.
          const backgroundPool = createPostgresPool(env.HYPERDRIVE.connectionString, { max: 1, idleTimeoutMillis: 0 });
          try { await withPostgres(backgroundPool, task); }
          finally { await backgroundPool.end(); }
        }, () => handler.fetch(request,env,ctx));
        return withSecurityHeaders(attachServerTiming(closePoolWithResponse(withSignPagePrivacy(pathname, response),pool,promise=>ctx.waitUntil(promise)), emitTiming));
      } catch (error) { await pool.end(); throw error; }
    }))))));
  },
});
