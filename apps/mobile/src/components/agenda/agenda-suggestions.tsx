import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { clockTime, dayMonth, type AgendaActivity, type AgendaProposal } from '@k5/contracts/agenda';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';

const sparkles = { ios: 'sparkles', android: 'auto_awesome' } as const;
const updates = ['reschedule', 'complete', 'cancel'];

export type ReviewOperation = 'create' | 'update';

/** A suggestion that names an activity, or reschedules, concludes or cancels one, changes it; any other creates. */
export const operationOf = (proposal: AgendaProposal): ReviewOperation => (proposal.payload.activityId || updates.includes(proposal.operation) ? 'update' : 'create');

const blank: AgendaActivity = {
  id: '', version: 1, kind: 'task', title: '', notes: '', status: 'pending', dueOn: null, startsAt: null, endsAt: null,
  clientId: null, caseId: null, assigneeId: null, createdAt: '', updatedAt: '',
};

/**
 * The activity the form starts from, as the web's review: a new one takes the suggestion's fields; a change takes them
 * over the activity it names. Another activity chosen in its place only takes the conclusion or the cancellation, never
 * the notes, links or schedule meant for the first.
 */
export function seedOf(proposal: AgendaProposal, base: AgendaActivity = blank): AgendaActivity {
  const named = !base.id || proposal.payload.activityId === base.id;
  const suggestion = named ? proposal.payload
    : proposal.operation === 'complete' ? { status: 'completed' as const } : proposal.operation === 'cancel' ? { status: 'cancelled' as const } : {};
  return { ...base, ...suggestion, id: base.id, version: base.version };
}

const whenOf = (proposal: AgendaProposal) => (proposal.payload.startsAt ? clockTime(proposal.payload.startsAt) : proposal.payload.dueOn ? dayMonth(proposal.payload.dueOn) : '');

/** What the Lume prepared and still waits for the person: tinted rows with the Lume's mark, each opening its review in the form. */
export function SuggestionRows({ proposals }: { proposals: AgendaProposal[] }) {
  const colors = useColors();
  if (!proposals.length) return null;
  return (
    <View accessibilityLabel="Sugestões do Lume" style={{ gap: 2 }}>
      {proposals.map(proposal => {
        const title = proposal.payload.title || proposal.message;
        const detail = proposal.payload.title && proposal.payload.title !== proposal.message ? `Sugestão do Lume · ${proposal.message}` : 'Sugestão do Lume · revise antes de salvar';
        return (
          <Pressable key={proposal.id} accessibilityRole="button" accessibilityLabel={`Revisar sugestão: ${title}`}
            onPress={() => router.push({ pathname: '/agenda-form', params: { sugestao: proposal.id } })}
            style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10,
              backgroundColor: colors.brandSoft, opacity: pressed ? 0.7 : 1 })}>
            <Icon name={sparkles} color={colors.brandInk} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={2} style={{ color: colors.foreground, fontSize: 16 }}>{title}</Text>
              <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              {whenOf(proposal) ? <Text style={{ color: colors.foreground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{whenOf(proposal)}</Text> : null}
              <Text style={{ color: colors.brandInk, fontSize: 12 }}>precisa de você</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Descrever ao Lume": opens the screen where the person tells the Lume what to organize. */
export function DescribeLink() {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/agenda-descrever')} hitSlop={8}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
      <Icon name={sparkles} color={colors.brandInk} />
      <Text style={{ color: colors.brandInk, fontSize: 15, fontWeight: '500' }}>Descrever ao Lume</Text>
    </Pressable>
  );
}
