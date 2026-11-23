import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { Icon } from '@/components/icon';
import { QuietButton } from '@/components/portal/portal-kit';
import { SmartWorking } from '@/components/smart-options';
import { AlertText } from '@/components/alert-text';
import { senderName } from '@/lib/google';
import { digestPeriodSpan, digestWhen, type DigestPeriod, type DigestThread, type EmailDigest, type Pending, type ThreadInsight } from '@/lib/mail-smart';
import { useColors } from '@/lib/theme';

/** The failure line and "Tentar novamente", as the web's smart options fail. */
export function SmartFailure({ error, onRetry }: { error: string; onRetry: () => void }) {
  const colors = useColors();
  return (
    <View style={{ gap: 12, paddingVertical: 20 }}>
      <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText>
      <QuietButton label="Tentar novamente" onPress={onRetry} />
    </View>
  );
}

/** A conversation the summary names: the subject and its date, the sender, and why it is there. */
function DigestRow({ thread, detail, onOpen }: { thread: DigestThread; detail?: string; onOpen: (thread: DigestThread) => void }) {
  const colors = useColors();
  const from = senderName(thread.from);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[thread.subject, from, digestWhen(thread.date), detail].filter(Boolean).join(', ')} onPress={() => onOpen(thread)}
      style={({ pressed }) => ({ paddingVertical: 10, gap: 2, backgroundColor: pressed ? colors.accent : 'transparent' })}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{thread.subject}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12, fontVariant: ['tabular-nums'] }}>{digestWhen(thread.date)}</Text>
      </View>
      <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{from}</Text>
      {detail ? <Text style={{ color: colors.mutedForeground, fontSize: 14, marginTop: 2 }}>{detail}</Text> : null}
    </Pressable>
  );
}

/** The web's DigestView once it answered: the headline, "Pedem atenção", the themes and the line saying the Lume wrote it. */
export function DigestBody({ digest, period, onOpen }: { digest: EmailDigest; period: DigestPeriod; onOpen: (thread: DigestThread) => void }) {
  const colors = useColors();
  const count = digest.count === 1 ? '1 conversa' : `${digest.count} conversas`;
  return (
    <View style={{ paddingTop: 20 }}>
      <Text selectable style={{ borderLeftWidth: 2, borderLeftColor: colors.brand, paddingLeft: 14, color: colors.foreground, fontSize: 16, lineHeight: 26 }}>{digest.headline}</Text>
      {digest.attention.length ? (
        <View style={{ marginTop: 28 }}>
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, marginBottom: 2 }}>Pedem atenção</Text>
          {digest.attention.map(item => <DigestRow key={item.threadId} thread={item} onOpen={onOpen} detail={`${item.reason}${item.needsReply ? ' Aguarda sua resposta.' : ''}`} />)}
        </View>
      ) : null}
      {digest.themes.map(theme => (
        <View key={theme.title} style={{ marginTop: 28 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 15, fontWeight: '600' }}>{theme.title}</Text>
          <Text selectable style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 22, marginTop: 4 }}>{theme.summary}</Text>
          {theme.threads.map(thread => <DigestRow key={thread.threadId} thread={thread} onOpen={onOpen} />)}
        </View>
      ))}
      <Text style={{ color: colors.subtleForeground, fontSize: 12, lineHeight: 18, marginTop: 28 }}>
        {count} {digestPeriodSpan[period]} na caixa de entrada{digest.truncated ? ', as mais recentes' : ''}, sem promoções e redes sociais.
        {digest.judged ? ' Prioridade e respostas pendentes julgadas pelo Jev (TypeSafe AI).' : ''} Resumo escrito pelo Lume; confira os e-mails antes de agir.
      </Text>
    </View>
  );
}

/**
 * The web's ThreadInsightView: the Lume's summary of the conversation, its points and whether it waits for an answer,
 * then the quick replies. A reply opens the editor with its text, to review; nothing is sent without the person.
 */
export function ThreadInsightView({ state, onUseReply, onRetry, onClose }: {
  state: Pending<ThreadInsight>; onUseReply: (body: string, seedId?: string) => void; onRetry: () => void; onClose: () => void;
}) {
  const colors = useColors();
  const frame = { borderBottomWidth: 1, borderBottomColor: colors.border };
  if (state.status === 'loading') return <View style={frame}><SmartWorking>Lendo a conversa…</SmartWorking></View>;
  if (state.status === 'failed') return <View style={frame}><SmartFailure error={state.error} onRetry={onRetry} /></View>;
  const insight = state.value;
  return (
    <View accessibilityLabel="Resumo do Lume" style={[frame, { paddingVertical: 20 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, borderLeftWidth: 2, borderLeftColor: colors.brand, paddingLeft: 14 }}>
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13 }}>Resumo do Lume</Text>
          <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22, marginTop: 8 }}>{insight.overview}</Text>
          {insight.points.length ? (
            <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
              {insight.points.map(point => <Text key={point} selectable style={{ color: colors.mutedForeground, fontSize: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>{point}</Text>)}
            </View>
          ) : null}
          {insight.needsReply === true ? <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '600', marginTop: 12 }}>Aguarda sua resposta.</Text> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Fechar resumo" onPress={onClose} hitSlop={8}
          style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Icon name={{ ios: 'xmark', android: 'close' }} color={colors.mutedForeground} size={18} />
        </Pressable>
      </View>
      {insight.replies.length ? (
        <View style={{ marginTop: 24 }}>
          <Text accessibilityRole="header" style={{ color: colors.mutedForeground, fontSize: 13, marginBottom: 2 }}>Respostas rápidas</Text>
          {insight.replies.map(reply => (
            <Pressable key={reply.intent} accessibilityRole="button" accessibilityLabel={`${reply.label}: ${reply.body}`} accessibilityHint="Abre a resposta no editor"
              onPress={() => onUseReply(reply.body, reply.seedId)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingVertical: 10, backgroundColor: pressed ? colors.accent : 'transparent' })}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{reply.label}</Text>
                <Text numberOfLines={2} style={{ color: colors.mutedForeground, fontSize: 14 }}>{reply.body}</Text>
              </View>
              <Icon name={{ ios: 'arrow.right', android: 'arrow_forward' }} color={colors.mutedForeground} size={16} />
            </Pressable>
          ))}
          <Text style={{ color: colors.subtleForeground, fontSize: 12, marginTop: 8 }}>A resposta abre no editor para você revisar; nada é enviado sem você.</Text>
        </View>
      ) : <Text style={{ color: colors.subtleForeground, fontSize: 12, marginTop: 16 }}>Esta conversa não parece pedir resposta.</Text>}
    </View>
  );
}
