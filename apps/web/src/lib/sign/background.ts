import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { after } from 'next/server';
import { captureOperationalError } from '@/lib/observability/report';
import { deliverSignNotices } from './delivery';
import { processNextSignFinalization } from './finalization';
import type { Envelope, EnvelopeKey } from './records';

type BackgroundRunner = (task: () => Promise<void>) => Promise<void>;
const backgroundRunner = new AsyncLocalStorage<BackgroundRunner>();

export function withSignBackgroundRunner<T>(runner: BackgroundRunner, action: () => T) {
  return backgroundRunner.run(runner, action);
}

export function scheduleSignWork(key: EnvelopeKey, status: Envelope['status']) {
  if (status !== 'sent' && status !== 'in_progress' && status !== 'finalizing') return;
  const task = async () => {
    if (status === 'finalizing') await processNextSignFinalization(key);
    await deliverSignNotices(key);
  };
  const runner = backgroundRunner.getStore();
  const work = (runner ? runner(task) : task()).catch(() => {
    captureOperationalError(new Error('Falha na execução da fila de assinatura.'), 'sign.background', { status });
  });
  // O vinext usa waitUntil para uma promessa iniciada durante a requisição.
  if (runner) after(work);
}
