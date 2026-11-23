import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import { collapsedPlanSummary, latestPlanStep, planDefaultExpanded, planProgress, type Plan, type PlanStep, type StepState } from '@k5/contracts/chat-plan';
import { useColors } from '@/lib/theme';

type Colors = ReturnType<typeof useColors>;

const STATE_MARK: Record<Exclude<StepState, 'running'>, string> = { done: '✓', failed: '✕', needs: '!', cancelled: '–', pending: '○' };
const STATE_LABEL: Record<StepState, string> = { done: 'concluída', failed: 'com falha', running: 'em andamento', needs: 'precisa de você', cancelled: 'cancelada', pending: 'aguardando' };

function StepRow({ step, colors }: { step: PlanStep; colors: Colors }) {
  const tone = step.state === 'failed' ? colors.destructive : step.state === 'needs' ? colors.brandInk : colors.mutedForeground;
  return (
    <View accessible accessibilityLabel={`${step.title}, ${STATE_LABEL[step.state]}${step.detail ? `. ${step.detail}` : ''}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
      <View style={{ width: 18, alignItems: 'center', paddingTop: 2 }}>
        {step.state === 'running' ? <ActivityIndicator size="small" color={colors.brand} /> : <Text style={{ color: tone, fontSize: 14, fontWeight: '600' }}>{STATE_MARK[step.state]}</Text>}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: step.state === 'cancelled' || step.state === 'pending' ? colors.mutedForeground : colors.foreground, fontSize: 15, lineHeight: 21 }}>{step.title}</Text>
        {step.detail ? <Text style={{ color: tone, fontSize: 13, lineHeight: 18 }}>{step.detail}</Text> : null}
      </View>
    </View>
  );
}

function StepList({ plan, colors }: { plan: Plan; colors: Colors }) {
  return <View style={{ gap: 10 }}>{plan.steps.map(step => <StepRow key={step.id} step={step} colors={colors} />)}</View>;
}

/**
 * What the turn did, above the answer, as on the web: the plan card while a declared plan runs, the current
 * step otherwise, and one collapsed row once the turn ends, open when a step failed or needs the person.
 */
export function TurnSteps({ plan, running }: { plan: Plan; running: boolean }) {
  const colors = useColors();
  const [override, setOverride] = useState<boolean | null>(null);
  if (!plan.steps.length) return null;

  if (running && plan.declared) {
    return (
      <View accessibilityLabel="Plano do Lume" style={{ gap: 12, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.md, backgroundColor: colors.card }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Plano do Lume · {planProgress(plan)}</Text>
        <StepList plan={plan} colors={colors} />
      </View>
    );
  }
  if (running) {
    const current = latestPlanStep({ ...plan, steps: plan.steps.filter(step => step.id !== 'running') });
    return current ? <StepRow step={current} colors={colors} /> : null;
  }

  const expanded = override ?? planDefaultExpanded(plan, false);
  return (
    <View style={{ gap: 10 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOverride(!expanded)} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{collapsedPlanSummary(plan)} {expanded ? '▴' : '▾'}</Text>
      </Pressable>
      {expanded && <StepList plan={plan} colors={colors} />}
    </View>
  );
}
