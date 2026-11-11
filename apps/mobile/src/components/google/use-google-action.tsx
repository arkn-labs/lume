import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { approvalOf, approvalReview, approve, googleCall, googleError, type PendingApproval } from '@/lib/google';
import { useColors } from '@/lib/theme';

/** Thrown when the person cancels the confirmation: the write never happens, and no error is shown. */
export class GoogleCancelled extends Error {
  constructor() { super('Operação cancelada.'); }
}

/** The confirmation's body: the exact fields the server bound to the proposal, as the web's GoogleApprovalReview. */
function Review({ approvalId, onReady }: { approvalId: string; onReady: (ready: boolean) => void }) {
  const colors = useColors();
  const [review, setReview] = useState<{ label: string; value: string }[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    onReady(false);
    approvalReview(approvalId)
      .then(found => { if (active) { setReview(found); onReady(true); } })
      .catch(cause => { if (active) setError(googleError(cause, 'Não foi possível carregar a confirmação.')); });
    return () => { active = false; };
  }, [approvalId, onReady]);
  if (error) return <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text>;
  if (!review) return <ActivityIndicator accessibilityLabel="Carregando a confirmação" color={colors.brand} />;
  return (
    <View style={{ gap: 12 }}>
      {review.map((item, index) => (
        <View key={index} style={{ gap: 2 }}>
          <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '600' }}>{item.label}</Text>
          <Text selectable style={{ color: colors.mutedForeground, fontSize: 14 }}>{item.value || '—'}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * The web's useGoogleAction: a write the office's rules hold for confirmation opens "Confirme a ação no Google" with
 * what will be done; Confirmar approves the proposal and sends the same request again with its id, Cancelar drops it.
 */
export function useGoogleAction() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const [pending, setPending] = useState<PendingApproval | null>(null);
  const [ready, setReady] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const decision = useRef<((approved: boolean) => void) | null>(null);
  useEffect(() => () => decision.current?.(false), []);

  const run = useCallback(async <T,>(operation: string, input: Record<string, unknown>): Promise<T> => {
    try {
      return await googleCall<T>(operation, input);
    } catch (cause) {
      const approval = approvalOf(cause);
      if (!approval) throw cause;
      if (decision.current) throw new Error('Conclua a confirmação em aberto antes de continuar.');
      setReady(false); setError(''); setPending(approval);
      const approved = await new Promise<boolean>(resolve => { decision.current = resolve; });
      decision.current = null; setPending(null);
      if (!approved) throw new GoogleCancelled();
      return googleCall<T>(operation, { ...input, approvalId: approval.id });
    }
  }, []);

  async function confirm() {
    if (!pending) return;
    setConfirming(true); setError('');
    try {
      await approve(pending.id);
      decision.current?.(true);
    } catch (cause) {
      setError(googleError(cause, 'Não foi possível confirmar.'));
    } finally {
      setConfirming(false);
    }
  }
  const cancel = () => { if (!confirming) decision.current?.(false); };

  const sheet = (
    <Modal visible={Boolean(pending)} transparent animationType="slide" onRequestClose={cancel}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancelar" importantForAccessibility="no" onPress={cancel} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <View style={{ maxHeight: '80%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: bottom + 16, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 18, fontWeight: '600' }}>Confirme a ação no Google</Text>
        {pending ? <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{pending.message}</Text> : null}
        <ScrollView style={{ flexGrow: 0 }}>{pending ? <Review approvalId={pending.id} onReady={setReady} /> : null}</ScrollView>
        {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
        <PrimaryButton label="Confirmar" busyLabel="Confirmando…" busy={confirming} disabled={!ready} onPress={() => void confirm()} />
        <QuietButton label="Cancelar" disabled={confirming} onPress={cancel} />
      </View>
    </Modal>
  );
  return { run, sheet };
}
