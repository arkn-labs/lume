import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import type { PersonalMessage } from '@k5/contracts/messages/personal-chat';
import { caseInvitationLabels, documentShareLabels, emailDeliveryLabels, messageDate } from '@k5/contracts/messages/display';
import { messageError, openSharedDocument, revokeShare } from '@/lib/messages';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

const CASE_PATH = '/app/vault/cases/';
/** The case an accepted invitation leads to, when its page is a case of the Cofre the app has. */
const caseOf = (actionPath: string | null) => (actionPath?.startsWith(CASE_PATH) ? actionPath.slice(CASE_PATH.length).split(/[/?#]/)[0] || null : null);

/** A text-only action inside a message: an underlined link, a muted action or a destructive one. */
export function Quiet({ label, tone = 'muted', disabled, onPress }: { label: string; tone?: 'muted' | 'destructive' | 'link'; disabled?: boolean; onPress: () => void }) {
  const colors = useColors();
  const color = tone === 'destructive' ? colors.destructive : tone === 'link' ? colors.foreground : colors.mutedForeground;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, marginHorizontal: -10, borderRadius: 8, alignSelf: 'flex-start', backgroundColor: pressed ? colors.accent : 'transparent', opacity: disabled ? 0.5 : 1 })}>
      <Text style={{ color, fontSize: 14, fontWeight: tone === 'link' ? '500' : '400', textDecorationLine: tone === 'link' ? 'underline' : 'none' }}>{label}</Text>
    </Pressable>
  );
}

/** What is said under the person's own message: read or sent in the app, or where the e-mail stands. */
function deliveryOf(message: Extract<PersonalMessage, { direction: 'outgoing' }>) {
  const { delivery } = message;
  if (delivery.kind === 'in_app') return delivery.state === 'read' ? 'Lida' : 'Enviada';
  return `${emailDeliveryLabels[delivery.state]}${delivery.errorLabel ? `. ${delivery.errorLabel}` : ''}`;
}

/**
 * A message as the web's conversation draws it: the person's own in a muted bubble on the right, the other's
 * plain on the left. A shared document opens in another app of the phone, and whoever shared it can take the
 * access back; a case invitation says where it stands, its page opens on the web.
 */
export function MessageEntry({ message, onChanged }: { message: PersonalMessage; onChanged: () => void }) {
  const colors = useColors();
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState('');
  const own = message.direction === 'outgoing';
  const { body } = message;
  const when = messageDate(message.createdAt);

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); } catch (cause) { setError(messageError(cause)); } finally { setBusy(false); }
  }
  const revoke = () => act(async () => {
    if (body.kind !== 'document_share') return;
    await revokeShare(body.shareId);
    setRevoked(true); setConfirmRevoke(false); onChanged();
  });
  const open = () => act(async () => { if (body.kind === 'document_share') await openSharedDocument(body); });

  const shareState = body.kind === 'document_share' ? (revoked ? 'revoked' : body.state) : null;
  return (
    <View accessible={false} style={{ gap: 4, alignItems: own ? 'flex-end' : 'flex-start', paddingHorizontal: 16, paddingVertical: 8 }}>
      <View style={[{ maxWidth: '86%', gap: 6 }, own ? { backgroundColor: colors.muted, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 } : { paddingVertical: 2 }]}>
        {body.kind === 'text' ? <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 23 }}>{body.text}</Text> : null}
        {body.kind === 'document_share' && shareState ? <>
          {shareState === 'active' && body.contentUrl
            ? <Quiet label={busy && !confirmRevoke ? 'Abrindo…' : body.name} tone="link" disabled={busy} onPress={() => void open()} />
            : <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{body.name}</Text>}
          <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Versão {body.version} · {documentShareLabels[shareState]}</Text>
          {body.canRevoke && (shareState === 'active' || shareState === 'pending_claim') ? (confirmRevoke ? (
            <View style={{ gap: 4 }}>
              <Text style={{ color: colors.foreground, fontSize: 14 }}>Remover o acesso a este documento?</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
                <Quiet label={busy ? 'Removendo…' : 'Remover acesso'} tone="destructive" disabled={busy} onPress={() => void revoke()} />
                <Quiet label="Cancelar" disabled={busy} onPress={() => setConfirmRevoke(false)} />
              </View>
            </View>
          ) : <Quiet label="Remover acesso" disabled={busy} onPress={() => setConfirmRevoke(true)} />) : null}
        </> : null}
        {body.kind === 'case_invitation' ? <Invitation body={body} /> : null}
        {error ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText> : null}
      </View>
      <Text style={{ color: colors.mutedForeground, fontSize: 12, paddingHorizontal: 4 }}>
        {own ? `${when} · ${deliveryOf(message)}` : `${message.sender.name} · ${when}`}
      </Text>
    </View>
  );
}

/** A case invitation: the case and where the invitation stands. An accepted one opens its case; answering one is on the web. */
function Invitation({ body }: { body: Extract<PersonalMessage['body'], { kind: 'case_invitation' }> }) {
  const colors = useColors();
  const caseId = caseOf(body.actionPath);
  const pending = !caseId && body.actionPath?.startsWith('/invite/');
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{body.caseName}</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{caseInvitationLabels[body.state]}{pending ? ' · responda pela web' : ''}</Text>
      {caseId ? <Quiet label="Abrir caso" tone="link" onPress={() => router.push({ pathname: '/casos/[id]', params: { id: caseId } })} /> : null}
    </View>
  );
}
