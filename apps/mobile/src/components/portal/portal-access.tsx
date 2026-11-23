import { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { Text } from '@/components/text';
import { portalAccessStateWords, portalDeliveryNotice, type PortalManage } from '@k5/contracts/client-portal/contracts';
import { Fact } from '@/components/fact';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { invitationLink, invitePortal, resendPortalInvite, revokePortal } from '@/lib/portal';
import { useColors } from '@/lib/theme';
import { ActionResult, dateTime, QuietButton, useAction } from './portal-kit';

/** What the access's facts say, as the web's AccessPanel. */
function facts(access: PortalManage['access'], pendingInvite: boolean) {
  const sent = access?.inviteSentAt ? `enviado por e-mail em ${dateTime(access.inviteSentAt)}`
    : access?.inviteDelivery === 'failed' ? 'o envio por e-mail falhou; use o link' : access?.inviteDelivery === 'not_configured' ? 'não enviado por e-mail; use o link' : null;
  return [
    { label: 'Situação', value: access ? portalAccessStateWords[access.state] : 'Sem acesso ao portal' },
    { label: 'E-mail do acesso', value: access ? access.email : 'Ainda não informado' },
    { label: 'Último acesso', value: access?.lastAccessAt ? dateTime(access.lastAccessAt) : access?.acceptedAt ? 'Sem registro' : 'Nunca entrou' },
    ...(access && pendingInvite ? [{ label: 'Convite', value: [access.state === 'expired' ? 'expirou' : access.expiresAt ? `vale até ${dateTime(access.expiresAt)}` : '', sent].filter(Boolean).join(' · ') || 'sem envio registrado' }] : []),
    ...(access?.state === 'active' && access.acceptedAt ? [{ label: 'Acesso ativado em', value: dateTime(access.acceptedAt) }] : []),
  ];
}

/**
 * Where the lawyer turns the client's portal access on and off, as the web's AccessPanel: the e-mail, the invitation
 * (sent by e-mail, resent, or shared from the phone), the state and the last access. Turning it off ends the
 * client's portal sessions at once.
 */
export function PortalAccess({ clientId, initialEmail, data, onData }: { clientId: string; initialEmail: string; data: PortalManage; onData: (data: PortalManage) => void }) {
  const colors = useColors();
  const access = data.access;
  const [email, setEmail] = useState(access?.email ?? initialEmail);
  const [link, setLink] = useState('');
  const action = useAction();
  const pendingInvite = access?.state === 'invited' || access?.state === 'expired';
  const canInvite = !access || access.state === 'revoked' || access.state === 'active';
  const sameEmail = access?.state === 'active' && email.trim().toLowerCase() === access.email.toLowerCase();

  const issue = (operation: 'invite' | 'resend') => void action.run(async () => {
    const body = operation === 'invite' ? await invitePortal(clientId, email.trim(), access?.version ?? 0) : await resendPortalInvite(clientId, access!.version);
    onData(body);
    setLink(invitationLink(body.invitationPath));
    return portalDeliveryNotice[body.delivery](body.access?.email ?? email.trim());
  });
  const disable = () => Alert.alert('Desativar o acesso do cliente?',
    'O cliente sai do portal agora e não vê mais nada até você reativar. Documentos, mensagens e pendências ficam guardados aqui. Assinaturas já feitas continuam registradas.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Desativar acesso', style: 'destructive', onPress: () => void action.run(async () => {
        onData(await revokePortal(clientId, access!.version));
        setLink('');
        return 'Acesso desativado. O cliente saiu do portal na hora.';
      }) },
    ]);
  // The phone has no clipboard module in this build; the share sheet copies the link or sends it in another app.
  const share = () => void Share.share({ message: link }).catch(() => action.setError('Não foi possível abrir o compartilhamento.'));

  return (
    <View style={{ gap: 16 }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 22 }}>
        O cliente entra em /client com o próprio e-mail e a própria senha. No primeiro acesso ele recebe um link e escolhe a senha; o Lume nunca envia uma senha.
        O que você publica, pede ou escreve aqui é tudo o que ele vê. Observações internas e casos do Cofre permanecem no escritório.
      </Text>
      <View>{facts(access, pendingInvite).map(fact => <Fact key={fact.label} label={fact.label} value={fact.value} />)}</View>
      {canInvite ? (
        <View style={{ gap: 12 }}>
          <TextField label={!access ? 'E-mail para o acesso ao portal' : access.state === 'revoked' ? 'E-mail para reativar o acesso' : 'Trocar o e-mail do acesso'}
            value={email} onChangeText={setEmail} editable={!action.pending} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="off" maxLength={254} />
          <PrimaryButton label={!access ? 'Liberar acesso ao portal' : access.state === 'revoked' ? 'Reativar acesso' : 'Convidar com este e-mail'} busyLabel="Enviando…"
            busy={action.pending} disabled={!email.trim() || sameEmail} onPress={() => issue('invite')} />
          {access?.state === 'active' ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Convidar com outro e-mail encerra o acesso atual até que o novo convite seja aceito.</Text> : null}
        </View>
      ) : null}
      {pendingInvite ? <PrimaryButton label="Reenviar convite" busyLabel="Enviando…" busy={action.pending} onPress={() => issue('resend')} /> : null}
      {link ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '500' }}>Link do convite (de uso único)</Text>
          <Text selectable style={{ color: colors.foreground, fontSize: 15 }}>{link}</Text>
          <QuietButton label="Compartilhar link do convite" disabled={action.pending} onPress={share} />
        </View>
      ) : null}
      {access && access.state !== 'revoked' ? <QuietButton label="Desativar acesso ao portal" disabled={action.pending} onPress={disable} /> : null}
      <ActionResult error={action.error} notice={action.notice} />
    </View>
  );
}
