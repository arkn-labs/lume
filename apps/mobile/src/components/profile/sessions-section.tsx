import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { Text } from '@/components/text';
import type { OpenSession } from '@k5/contracts/profile';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { ProfileSectionHead } from '@/components/profile/section-head';
import { ApiRequestError } from '@/lib/api';
import { endSession, listSessions } from '@/lib/profile';
import { signOutEverywhere } from '@/lib/sign-out';
import { useColors } from '@/lib/theme';

const zone = 'America/Sao_Paulo';
const hour = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: zone });
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zone });
const RECENT_MS = 5 * 60_000;
const DAY_MS = 86_400_000;

/** When a session was last used, in words, as the web: "Agora", "Ontem às 18:20" or "12/10/2026 às 18:20". */
function lastUsed(iso: string) {
  const at = new Date(iso);
  const now = new Date();
  if (now.getTime() - at.getTime() < RECENT_MS) return 'Agora';
  const clock = hour.format(at);
  if (date.format(at) === date.format(now)) return `Hoje às ${clock}`;
  if (date.format(at) === date.format(new Date(now.getTime() - DAY_MS))) return `Ontem às ${clock}`;
  return `${date.format(at)} às ${clock}`;
}

/**
 * The web's "Sessões e dispositivos": where the account is open now, with the address masked, a way to end another
 * session, and "Sair de todos os dispositivos", which ends every session, this one included.
 */
export function SessionsSection() {
  const colors = useColors();
  const [sessions, setSessions] = useState<OpenSession[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSessions(await listSessions());
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar as sessões.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function end(session: OpenSession) {
    setBusy(session.id);
    setError('');
    try {
      await endSession(session.id);
      setSessions(current => current && current.filter(item => item.id !== session.id));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível encerrar a sessão.');
    } finally {
      setBusy(null);
    }
  }

  async function endAll() {
    setBusy('all');
    setError('');
    const failure = await signOutEverywhere();
    if (!failure) return;
    setBusy(null);
    Alert.alert('Não foi possível sair', failure);
  }

  const confirmEndAll = () => Alert.alert('Sair de todos os dispositivos?', 'Você sai em todos os aparelhos e no navegador.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Sair', style: 'destructive', onPress: () => void endAll() },
  ]);

  return (
    <View style={{ gap: 18 }}>
      <ProfileSectionHead title="Sessões e dispositivos">Veja onde sua conta está aberta. Se não reconhecer um acesso, encerre a sessão e troque a senha.</ProfileSectionHead>
      <View style={{ gap: 12 }}>
        {!sessions && !error ? <ActivityIndicator accessibilityLabel="Carregando as sessões…" color={colors.brand} style={{ alignSelf: 'flex-start' }} /> : null}
        {(sessions ?? []).map(session => (
          <View key={session.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.foreground, fontSize: 15 }}>{session.device}</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{lastUsed(session.lastUsedAt)}{session.ip ? `, endereço ${session.ip}` : ''}</Text>
            </View>
            {session.current
              ? <Text style={{ color: colors.brandInk, fontSize: 13, fontWeight: '500' }}>Este dispositivo</Text>
              : <QuietButton bare label={busy === session.id ? 'Encerrando…' : 'Encerrar'} accessibilityLabel={`Encerrar a sessão de ${session.device}`} disabled={busy !== null} onPress={() => void end(session)} />}
          </View>
        ))}
        {error ? <>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText>
          {!sessions ? <QuietButton label="Tentar novamente" onPress={() => void load()} /> : null}
        </> : null}
        <QuietButton label={busy === 'all' ? 'Saindo…' : 'Sair de todos os dispositivos'} disabled={busy !== null} onPress={confirmEndAll} />
      </View>
    </View>
  );
}
