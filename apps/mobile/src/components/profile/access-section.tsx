import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Text } from '@/components/text';
import {
  EMAIL_MAX, PASSWORD_MAX, PASSWORD_MIN, accessErrorMessage, accessIntro, emailChangeOutcome, emailChangeProblem, normalizedEmail,
  passwordChangedMessage, passwordChangeProblem,
} from '@k5/contracts/account-access';
import { AlertText } from '@/components/alert-text';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { authClient } from '@/lib/auth';
import { changeEmail, changePassword, getProfile } from '@/lib/profile';
import { useColors } from '@/lib/theme';

const OFFLINE_MESSAGE = 'Não foi possível conectar ao Lume. Confira a internet e tente novamente.';

const refreshSession = () => authClient.$store.atoms.session.get().refetch();

function FormResult({ error, done }: { error: string; done: string }) {
  const colors = useColors();
  if (error) return <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText>;
  return done ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{done}</Text> : null;
}

function FormTitle({ title, detail }: { title: string; detail: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: 2 }}>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{title}</Text>
      <Text selectable style={{ color: colors.mutedForeground, fontSize: 14 }}>{detail}</Text>
    </View>
  );
}

/**
 * The web's "Acesso": the e-mail and the password used to sign in, both changed with the current password. A
 * confirmed address can only move once the link sent to the new one is opened; the web reads that from the server's
 * e-mail delivery, the app from whether this account's address was confirmed.
 */
export function AccessSection() {
  const colors = useColors();
  const { data: session } = authClient.useSession();
  if (!session) return null;
  const confirmation = session.user.emailVerified === true;
  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Acesso</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{accessIntro(confirmation)}</Text>
      </View>
      <EmailForm email={session.user.email} confirmation={confirmation} />
      <PasswordForm />
    </View>
  );
}

function EmailForm({ email, confirmation }: { email: string; confirmation: boolean }) {
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function submit() {
    setError(''); setDone('');
    const problem = emailChangeProblem({ newEmail, currentEmail: email, password });
    if (problem) { setError(problem); return; }
    const requested = normalizedEmail(newEmail);
    setBusy(true);
    try {
      const refused = await changeEmail(requested, password);
      if (refused) { setError(accessErrorMessage(refused, 'Não foi possível alterar o e-mail.')); return; }
      const outcome = emailChangeOutcome({ requested, previous: email, now: (await getProfile()).email, confirmation });
      if (outcome.state === 'taken') { setError(outcome.message); return; }
      setNewEmail(''); setPassword(''); setDone(outcome.message);
      if (outcome.state === 'changed') void refreshSession();
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : OFFLINE_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <FormTitle title="E-mail" detail={email} />
      <TextField label="Novo e-mail" value={newEmail} onChangeText={setNewEmail} maxLength={EMAIL_MAX} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" />
      <TextField label="Senha atual" value={password} onChangeText={setPassword} maxLength={PASSWORD_MAX} secureTextEntry autoComplete="current-password" textContentType="password" />
      <FormResult error={error} done={done} />
      <PrimaryButton label="Alterar e-mail" busyLabel="Alterando…" busy={busy} onPress={() => void submit()} />
    </View>
  );
}

function PasswordForm() {
  const colors = useColors();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function submit() {
    setError(''); setDone('');
    const problem = passwordChangeProblem({ current, next, confirm });
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const refused = await changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: revokeOthers });
      if (refused) { setError(accessErrorMessage(refused, 'Não foi possível alterar a senha.')); return; }
      setCurrent(''); setNext(''); setConfirm('');
      setDone(passwordChangedMessage(revokeOthers));
    } catch {
      setError(OFFLINE_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <FormTitle title="Senha" detail={`Pelo menos ${PASSWORD_MIN} caracteres.`} />
      <TextField label="Senha atual" value={current} onChangeText={setCurrent} maxLength={PASSWORD_MAX} secureTextEntry autoComplete="current-password" textContentType="password" />
      <TextField label="Nova senha" value={next} onChangeText={setNext} maxLength={PASSWORD_MAX} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <TextField label="Confirmar nova senha" value={confirm} onChangeText={setConfirm} maxLength={PASSWORD_MAX} secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 16 }}>Encerrar a sessão nos outros dispositivos</Text>
        <Switch accessibilityLabel="Encerrar a sessão nos outros dispositivos" value={revokeOthers} onValueChange={setRevokeOthers} disabled={busy} />
      </View>
      <FormResult error={error} done={done} />
      <PrimaryButton label="Alterar senha" busyLabel="Alterando…" busy={busy} onPress={() => void submit()} />
    </View>
  );
}
