import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';
import { AlertText } from '@/components/alert-text';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { ApiRequestError } from '@/lib/api';
import { CHECKLIST_COPY, updateOnboarding, type ChecklistStep, type ChecklistStepState, type OnboardingChecklist, type OnboardingState, type OnboardingUpdate } from '@/lib/first-steps';
import { useColors } from '@/lib/theme';
import { Section } from './section';

type Glyph = ComponentProps<typeof Icon>['name'];

const GLYPHS: Record<ChecklistStepState, Glyph> = {
  pending: { ios: 'circle', android: 'radio_button_unchecked' },
  processing: { ios: 'arrow.triangle.2.circlepath', android: 'progress_activity' },
  done: { ios: 'checkmark.circle', android: 'check_circle' },
  skipped: { ios: 'circle.dashed', android: 'do_not_disturb_on' },
};
const STATUS: Partial<Record<ChecklistStepState, string>> = { processing: 'Processando o documento…', skipped: 'Pulado' };

/** Where each step's work is done, as the web's `checklistHref`. The Lume step opens the case it reads, or the Cofre. */
function go(step: ChecklistStep, caseId: string | null) {
  if (step.id === 'client') router.push('/cliente-form');
  else if (step.id === 'task') router.push({ pathname: '/agenda-form', params: { tipo: 'task' } });
  else if (step.id === 'lume' && caseId) router.push({ pathname: '/casos/[id]', params: { id: caseId } });
  else router.navigate('/casos');
}

/** The web's SegmentedBar with units: one segment per step, green for the done ones. */
function Progress({ done, total }: { done: number; total: number }) {
  const colors = useColors();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${done} de ${total} passos concluídos`} style={{ flexDirection: 'row', gap: 3, height: 8 }}>
      {Array.from({ length: total }, (_, index) => (
        <View key={index} style={{ flex: 1, borderRadius: 4, backgroundColor: index < done ? colors.success : colors.borderStrong }} />
      ))}
    </View>
  );
}

function StepRow({ step, caseId, busy, onSkip }: { step: ChecklistStep; caseId: string | null; busy: boolean; onSkip: () => void }) {
  const colors = useColors();
  const copy = CHECKLIST_COPY[step.id];
  const done = step.state === 'done';
  const status = STATUS[step.state];
  const body = (
    <>
      <Icon name={GLYPHS[step.state]} color={done ? colors.success : colors.mutedForeground} size={18} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: done ? colors.mutedForeground : colors.foreground, fontSize: 15, fontWeight: done ? '400' : '500' }}>{copy.title}</Text>
        {done ? null : <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{status ?? copy.detail}</Text>}
      </View>
    </>
  );
  const row = { flex: 1, minWidth: 0, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 4, borderRadius: 8 } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {done ? <View accessible accessibilityLabel={`${copy.title}: concluído`} style={row}>{body}</View> : (
        <Pressable accessibilityRole="link" accessibilityLabel={`${copy.action}: ${copy.title}`} onPress={() => go(step, caseId)}
          style={({ pressed }) => ({ ...row, backgroundColor: pressed ? colors.accent : 'transparent' })}>{body}</Pressable>
      )}
      {step.state === 'pending' ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Pular: ${copy.title}`} accessibilityState={{ disabled: busy }} disabled={busy} onPress={onSkip} hitSlop={4}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 22, backgroundColor: pressed ? colors.accent : 'transparent' })}>
          <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Pular</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * "Primeiros passos", as the web's: the office's most common path, each step ticked once its record exists. The person
 * can skip a step or dismiss the list, and the choice is kept on the account; the list leaves once nothing is pending.
 */
export function FirstSteps({ checklist, onChange }: { checklist: OnboardingChecklist | null; onChange: (state: OnboardingState) => void }) {
  const colors = useColors();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState('');
  if (!checklist) return null;
  const done = checklist.steps.filter(step => step.state === 'done').length;
  const total = checklist.steps.length;

  async function update(change: OnboardingUpdate, notice: string) {
    setBusy('skip' in change ? change.skip : 'dismiss');
    setFailure('');
    try {
      onChange(await updateOnboarding(change));
      AccessibilityInfo.announceForAccessibility(notice);
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError && cause.status === 0 ? cause.message : 'Não foi possível salvar sua escolha. Tente novamente.');
    } finally { setBusy(null); }
  }

  return (
    <Section title="Primeiros passos" action={{ label: 'Dispensar', busy: busy !== null, onPress: () => void update({ dismiss: true }, 'Primeiros passos dispensados.') }}>
      <View style={{ gap: 6 }}>
        <Progress done={done} total={total} />
        <Text style={{ color: colors.successInk, fontSize: 13, fontWeight: '500' }}>{`${done} de ${total} concluídos`}</Text>
      </View>
      <View style={{ gap: 2 }}>
        {checklist.steps.map(step => (
          <StepRow key={step.id} step={step} caseId={checklist.caseId} busy={busy !== null}
            onSkip={() => void update({ skip: step.id }, `Passo pulado: ${CHECKLIST_COPY[step.id].title}.`)} />
        ))}
      </View>
      {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
    </Section>
  );
}
