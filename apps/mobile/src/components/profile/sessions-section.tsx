import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/text';
import type { OpenSession } from '@k5/contracts/profile';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { endSession, listSessions } from '@/lib/profile';
import { useColors } from '@/lib/theme';

const when = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/**
 * The web's "Sessões e dispositivos": where the account is open now, with the address masked, and a way to end
 * another session. Ending them all is this screen's "Sair".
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

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Sessões e dispositivos</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>Onde sua conta está aberta agora. Se não reconhecer um acesso, encerre a sessão e troque a senha.</Text>
      </View>
      {!sessions && !error ? <ActivityIndicator accessibilityLabel="Carregando as sessões…" color={colors.brand} style={{ alignSelf: 'flex-start' }} /> : null}
      {(sessions ?? []).map(session => (
        <View key={session.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.foreground, fontSize: 16 }}>{session.device}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{session.ip ?? 'Endereço não registrado'} · último uso {when.format(new Date(session.lastUsedAt))}</Text>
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
    </View>
  );
}
