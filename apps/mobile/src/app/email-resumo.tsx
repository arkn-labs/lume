import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from '@/components/text';
import { Choices } from '@/components/choice-field';
import { DigestBody, SmartFailure } from '@/components/google/mail-smart';
import { SmartWorking } from '@/components/smart-options';
import { googleError } from '@/lib/google';
import { digestPeriodNames, digestPeriodSpan, digestPeriods, requestDigest, type DigestPeriod, type DigestThread, type EmailDigest, type Pending } from '@/lib/mail-smart';
import { useColors } from '@/lib/theme';

const periodOptions = digestPeriods.map(value => ({ value, label: digestPeriodNames[value] }));

/**
 * The web's "Resumo dos e-mails": the person picks the period (Dia, Semana, Mês) and the Lume summarizes the inbox of
 * that span. Each period's answer is kept while the screen is open, as the web keeps it while its page is; nothing is stored.
 */
export default function EmailDigestScreen() {
  const colors = useColors();
  const [period, setPeriod] = useState<DigestPeriod | null>(null);
  const [digests, setDigests] = useState<Partial<Record<DigestPeriod, Pending<EmailDigest>>>>({});
  const requests = useRef(new Map<DigestPeriod, AbortController>());
  useEffect(() => { const open = requests.current; return () => open.forEach(controller => controller.abort()); }, []);

  function load(next: DigestPeriod, force = false) {
    if (!force && digests[next] && digests[next]!.status !== 'failed') return;
    requests.current.get(next)?.abort();
    const controller = new AbortController();
    requests.current.set(next, controller);
    setDigests(current => ({ ...current, [next]: { status: 'loading' } }));
    requestDigest(next, controller.signal)
      .then(value => setDigests(current => ({ ...current, [next]: { status: 'ready', value } })))
      .catch(cause => { if (!controller.signal.aborted) setDigests(current => ({ ...current, [next]: { status: 'failed', error: googleError(cause, 'Não foi possível preparar o resumo. Tente novamente.') } })); })
      .finally(() => { if (requests.current.get(next) === controller) requests.current.delete(next); });
  }
  const choose = (next: DigestPeriod | '') => { if (!next) return; setPeriod(next); load(next); };
  const open = (thread: DigestThread) => router.push({ pathname: '/email/[id]', params: { id: thread.threadId, assunto: thread.subject } });
  const state = period ? digests[period] : undefined;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: 'Resumo dos e-mails' }} />
      <Choices<DigestPeriod | ''> label="Período do resumo" value={period ?? ''} options={periodOptions} onChange={choose} />
      {!period ? <Text style={{ color: colors.mutedForeground, fontSize: 15, paddingVertical: 24 }}>Escolha o período do resumo.</Text> : null}
      {period && (!state || state.status === 'loading') ? <SmartWorking>Lendo seus e-mails {digestPeriodSpan[period]}…</SmartWorking> : null}
      {period && state?.status === 'failed' ? <SmartFailure error={state.error} onRetry={() => load(period, true)} /> : null}
      {period && state?.status === 'ready' ? <DigestBody digest={state.value} period={period} onOpen={open} /> : null}
    </ScrollView>
  );
}
