import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import * as WebBrowser from 'expo-web-browser';
import { tokens } from '@k5/design-tokens';
import { approvalDecision, approvalOutcome, approvalSummary, type ApprovalDecision, type ApprovalState } from '@k5/contracts/chat-approval-state';
import { MODULE_LABELS } from '@k5/contracts/chat-plan';
import { toolModule } from '@k5/contracts/chat-status';
import { linkTarget } from '@/components/markdown';
import { ApiRequestError, apiJson } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';

export type ApprovalData = { approvalId: string; capability?: string; summary: string; state: ApprovalState; result?: string; href?: string; preparedContent?: boolean };

const GOOGLE_WITHOUT_REVIEW = new Set(['k5_calendar_discard_pending', 'k5_calendar_unshare_event']);

/** "Enviar para Felipe no WhatsApp:\nOlá…" → the line that says what it is, and the content itself. */
function splitApproval(summary: string, fallback: string) {
  const [first, ...rest] = summary.trim().split('\n');
  const body = rest.join('\n').trim();
  return body ? { context: first.replace(/:$/, ''), body } : { context: fallback, body: summary.trim() };
}

/**
 * The only thing the Lume asks before acting. Confirmar runs on the server exactly the action it proposed.
 * Google actions and pages are reviewed in place on the web before they unlock, so the app sends them there.
 */
export function ApprovalCard({ data, conversationId, onDecided }: { data: ApprovalData; conversationId: string; onDecided: (approvalId: string, decision: ApprovalDecision) => void }) {
  const colors = useColors();
  const [busy, setBusy] = useState<'' | 'confirm' | 'cancel'>('');
  const [error, setError] = useState('');
  const capability = data.capability ?? '';
  const area = toolModule(capability);
  const { context, body } = splitApproval(approvalSummary(data.summary), area ? MODULE_LABELS[area] : 'Ação do Lume');
  const needsWebReview = Boolean(data.preparedContent) || capability.startsWith('k5_case_pages_') || (/^k5_(gmail|calendar|drive|docs)_/.test(capability) && !GOOGLE_WITHOUT_REVIEW.has(capability));
  const pending = data.state === 'pending';
  // What a confirmed action created or changed, under the same link rule as the answer's text.
  const opened = data.state === 'confirmed' && data.href ? linkTarget(data.href) : null;

  async function decide(decision: 'confirm' | 'cancel') {
    setBusy(decision);
    setError('');
    try {
      const result = await apiJson<unknown>(`/api/chat/approvals/${encodeURIComponent(data.approvalId)}`, { method: 'POST', body: JSON.stringify({ decision, conversationId }) });
      onDecided(data.approvalId, approvalDecision.parse(result));
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível concluir. Peça de novo ao Lume.');
    } finally {
      setBusy('');
    }
  }

  const button = (label: string, decision: 'confirm' | 'cancel', primary: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(busy), busy: busy === decision }}
      disabled={Boolean(busy)}
      onPress={() => void decide(decision)}
      style={{ flex: 1, minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radii.md, borderWidth: primary ? 0 : 1, borderColor: colors.input, backgroundColor: primary ? colors.primary : colors.card, opacity: busy && busy !== decision ? 0.6 : 1 }}
    >
      {busy === decision && <ActivityIndicator size="small" color={primary ? colors.primaryForeground : colors.foreground} />}
      <Text style={{ color: primary ? colors.primaryForeground : colors.foreground, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View accessibilityLabel="Confirmação" style={{ gap: 12, padding: 14, borderWidth: 1, borderColor: pending ? colors.brand : colors.border, borderRadius: tokens.radii.md, backgroundColor: colors.card }}>
      <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 18 }}>{context}</Text>
      <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>{body}</Text>
      {pending && (
        <>
          <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{approvalOutcome('pending', needsWebReview ? 'Para confirmar, revise esta ação no Lume pelo navegador.' : 'O Lume só faz isso depois que você confirmar.')}</Text>
          {needsWebReview && (
            <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(`${SERVER_URL}/app`)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: colors.brandInk, fontSize: 15 }}>Abrir o Lume no navegador</Text>
            </Pressable>
          )}
          {/* Cancelling needs no review, so it stays here even when confirming must happen on the web. */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {button('Cancelar', 'cancel', false)}
            {!needsWebReview && button('Confirmar', 'confirm', true)}
          </View>
        </>
      )}
      {data.state !== 'pending' && (
        <View style={{ gap: 4 }}>
          <Text accessibilityLiveRegion="polite" style={{ color: data.state === 'failed' ? colors.destructive : colors.mutedForeground, fontSize: 13 }}>
            {approvalOutcome(data.state, data.result)}
          </Text>
          {opened && (
            <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(opened)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: colors.brandInk, fontSize: 15 }}>Abrir</Text>
            </Pressable>
          )}
        </View>
      )}
      {error ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>{error}</AlertText> : null}
    </View>
  );
}
