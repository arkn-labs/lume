import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { collaborationLine, type CollaborationInvitation, type CollaborationOverview, type CollaborationPerson } from '@k5/contracts/office/display';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { collaborate, collaborationOverview, invitationLink, lookupProfile, type CollaborationAction, type ProfileCard } from '@/lib/office';
import { useColors } from '@/lib/theme';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const failureOf = (cause: unknown, fallback: string) => (cause instanceof ApiRequestError ? cause.message : fallback);
const day = (instant: string) => new Date(instant).toLocaleDateString('pt-BR');

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '').slice(0, 2)).toUpperCase();
}

function Avatar({ name }: { name: string }) {
  const colors = useColors();
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted }}>
      <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '500' }}>{initials(name)}</Text>
    </View>
  );
}

function Divider() {
  const colors = useColors();
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

/** A person of the list: the initials, the name (and "você"), the e-mail and the row's action. */
function PersonRow({ person, viewerId, children }: { person: CollaborationPerson; viewerId: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
      <Avatar name={person.name} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>
          {person.name}{person.id === viewerId ? <Text style={{ color: colors.mutedForeground, fontWeight: '400' }}> · você</Text> : null}
        </Text>
        <Text selectable style={{ color: colors.mutedForeground, fontSize: 14 }}>{person.email}</Text>
      </View>
      {children}
    </View>
  );
}

function Heading({ children }: { children: string }) {
  const colors = useColors();
  return <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 18, paddingTop: 20, paddingBottom: 4 }}>{children}</Text>;
}

/** The web's pause before it looks the typed address up. */
const LOOKUP_DELAY_MS = 450;

/** Under the invite field, as the web's: whether the typed address already has a Lume account. A failed lookup shows nothing. */
function InviteeHint({ email }: { email: string }) {
  const colors = useColors();
  const typed = email.trim().toLowerCase();
  const [result, setResult] = useState<{ email: string; profile: ProfileCard | null } | null>(null);
  useEffect(() => {
    if (!emailPattern.test(typed)) return;
    let active = true;
    const timer = setTimeout(() => {
      lookupProfile(typed).then(profile => { if (active) setResult({ email: typed, profile }); }, () => undefined);
    }, LOOKUP_DELAY_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [typed]);
  if (!emailPattern.test(typed) || result?.email !== typed) return null;
  if (!result.profile) return <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 13 }}>Ainda não tem conta no Lume. O convite gera um link para você enviar.</Text>;
  const profile = result.profile;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Avatar name={profile.name} />
      <Text style={{ flex: 1, color: colors.mutedForeground, fontSize: 13 }}>
        <Text style={{ color: colors.foreground, fontWeight: '500' }}>{profile.name}</Text> já usa o Lume{profile.headline ? ` · ${profile.headline}` : ''}. O convite chega na conta da pessoa.
      </Text>
    </View>
  );
}

/** Asks before a removal, as the web's dialog: the title, what happens, Cancelar and the action. */
function confirm(title: string, message: string, action: string, run: () => void) {
  Alert.alert(title, message, [{ text: 'Cancelar', style: 'cancel' }, { text: action, style: 'destructive', onPress: run }]);
}

/**
 * Associados, as the web's: the lawyers who work with the person, the invitations received (Aceitar, Recusar),
 * the ones sent and still pending (Cancelar), "Convidar associado" with the link to hand over, and the access history.
 * `tabs` are the Escritório views, drawn under the text as on the web.
 */
export function AssociatesView({ tabs }: { tabs: ReactNode }) {
  const colors = useColors();
  const [data, setData] = useState<CollaborationOverview | null>(null);
  const [failure, setFailure] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await collaborationOverview());
      setFailure('');
    } catch (cause) {
      setFailure(failureOf(cause, 'Não foi possível carregar.'));
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true); setError('');
    await load();
    setRefreshing(false);
  }

  async function act(body: CollaborationAction, done?: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await collaborate(body);
      if (done) setNotice(done);
      await load();
      return result;
    } catch (cause) {
      setError(failureOf(cause, 'Não foi possível concluir.'));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function invite() {
    const address = email.trim();
    if (!emailPattern.test(address)) { setError('Digite um e-mail válido.'); return; }
    const result = await act({ action: 'invite', invitation: { email: address } });
    if (!result?.path) return;
    setLink(invitationLink(result.path)); setEmail(''); setFormOpen(false);
    setNotice(result.deliveredInApp ? 'Convite disponível na conta da pessoa. Você também pode compartilhar o link.' : 'Convite criado. Envie o link para a pessoa. Não enviamos um e-mail.');
  }

  const respond = (item: CollaborationInvitation, accept: boolean) =>
    void act({ action: 'respond', id: item.id, accept }, accept ? 'Convite aceito. Vocês agora são associados.' : undefined);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
      {tabs}
      <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>Advogados que trabalham com você. Cada um pode incluir o outro como participante nos próprios casos.</Text>
      <PrimaryButton label={formOpen ? 'Fechar convite' : 'Convidar associado'} busyLabel="Aguarde…" disabled={busy} onPress={() => { setFormOpen(value => !value); setError(''); }} />
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text> : null}
      {link ? (
        <View style={{ gap: 8 }}>
          <Text selectable style={{ color: colors.foreground, fontSize: 14 }}>{link}</Text>
          <QuietButton label="Compartilhar link" onPress={() => void Share.share({ message: link })} />
        </View>
      ) : null}
      {formOpen ? (
        <View style={{ gap: 12 }}>
          <Divider />
          <TextField label="E-mail do advogado" value={email} onChangeText={setEmail} editable={!busy} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={254} autoFocus />
          <InviteeHint email={email} />
          <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>
            A associação sozinha não libera nenhum arquivo: cada um escolhe em quais dos próprios casos o outro participa. O convite expira em 7 dias, e a pessoa precisa entrar com este e-mail para aceitar.
          </Text>
          <PrimaryButton label="Criar convite" busyLabel="Criando convite…" busy={busy} disabled={!email.trim()} onPress={() => void invite()} />
        </View>
      ) : null}
      <Divider />

      {!data ? (failure ? (
        <View style={{ gap: 12, paddingVertical: 16 }}>
          <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.foreground, fontSize: 16 }}>{failure}</Text>
          <PrimaryButton label="Tentar novamente" busyLabel="Carregando…" onPress={() => void load()} />
        </View>
      ) : <ActivityIndicator accessibilityLabel="Carregando associados e convites…" color={colors.brand} style={{ paddingVertical: 32 }} />) : <>
        {data.incoming.length ? <View accessibilityLabel="Convites recebidos">
          <Heading>Convites recebidos</Heading>
          {data.incoming.map(item => (
            <View key={item.id} style={{ gap: 4, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{item.inviterName}</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Convidou você para ser associado</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Expira em {day(item.expiresAt)}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 6 }}>
                <QuietButton bare label="Recusar" disabled={busy} onPress={() => respond(item, false)} />
                <View style={{ flex: 1 }}><PrimaryButton label="Aceitar convite" busyLabel="Aguarde…" disabled={busy} onPress={() => respond(item, true)} /></View>
              </View>
            </View>
          ))}
        </View> : null}

        {data.associates.length ? data.associates.map(person => (
          <View key={person.id}>
            <PersonRow person={person} viewerId={data.viewerId}>
              <QuietButton bare label="Remover" accessibilityLabel={`Remover ${person.name} dos associados`} disabled={busy}
                onPress={() => confirm(`Remover ${person.name} dos associados?`, 'Vocês deixam de ser associados e cada um sai dos casos do outro. Arquivos e alterações já feitos permanecem.',
                  'Remover', () => void act({ action: 'associate', userId: person.id }))} />
            </PersonRow>
            <Divider />
          </View>
        )) : <Text style={{ color: colors.subtleForeground, fontSize: 15, paddingVertical: 24 }}>Nenhum associado ainda. Convide um advogado pelo e-mail.</Text>}

        {data.outgoing.length ? <View>
          <Heading>Convites pendentes</Heading>
          {data.outgoing.map(item => (
            <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{item.email}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Expira em {day(item.expiresAt)}</Text>
              </View>
              <QuietButton bare label="Cancelar convite" accessibilityLabel={`Cancelar o convite de ${item.email}`} disabled={busy} onPress={() => void act({ action: 'cancel', id: item.id })} />
            </View>
          ))}
        </View> : null}

        {data.history.length ? <View style={{ paddingTop: 16 }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: historyOpen }} onPress={() => setHistoryOpen(value => !value)}
            style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{historyOpen ? '▾' : '▸'}</Text>
            <Text style={{ color: colors.foreground, fontSize: 15 }}>Histórico de acessos</Text>
          </Pressable>
          {historyOpen ? data.history.map(item => (
            <View key={item.id} style={{ gap: 4, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={{ color: colors.foreground, fontSize: 15 }}>{item.actorName} {collaborationLine(item.action, item.targetName)}</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{new Date(item.createdAt).toLocaleString('pt-BR')}</Text>
            </View>
          )) : null}
        </View> : null}
      </>}
    </ScrollView>
  );
}
