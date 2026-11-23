import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { authClient } from '@/lib/auth';
import { listConversations } from '@/lib/conversations';
import { listCases } from '@/lib/cases';
import { dayOf } from '@/lib/day-overview';
import { loadOnboarding, type OnboardingState } from '@/lib/first-steps';
import { firstName, greeting, loadNeeds, needsYou, type NeedCard } from '@/lib/inicio';
import { useColors } from '@/lib/theme';
import { loadWeekDueDates, weekStrip } from '@/lib/week';
import { FirstSteps } from './first-steps';
import { NeedCards } from './need-cards';
import { Quiet, Section } from './section';
import { WeekSummary } from './week-summary';

type Loaded<T> = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; value: T };

/** Keeps what was on screen when a refresh fails; a first load that fails says so. */
const kept = <T,>(current: Loaded<T>): Loaded<T> => (current.state === 'ready' ? current : { state: 'failed' });

/**
 * The web's Início, on the new request: the greeting, the field that starts the conversation, what needs the person,
 * the week's deadlines and the first steps. While the person writes, only the greeting and the field stay, as on the web.
 */
export function Inicio({ composing, composer }: { composing: boolean; composer: ReactNode }) {
  const colors = useColors();
  const { data: session } = authClient.useSession();
  const [needs, setNeeds] = useState<Loaded<NeedCard[]>>({ state: 'loading' });
  const [week, setWeek] = useState<Loaded<string[]>>({ state: 'loading' });
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const request = useRef(0);
  const now = new Date();
  const dayKey = dayOf(now).today;
  const day = useMemo(() => dayOf(new Date(`${dayKey}T12:00:00`)), [dayKey]);

  const load = useCallback(async () => {
    const mine = ++request.current;
    const live = () => mine === request.current;
    await Promise.all([
      Promise.all([loadNeeds(day), listCases().catch(() => []), listConversations().catch(() => [])])
        .then(([sources, cases, conversations]) => {
          if (!live()) return;
          const caseNames = Object.fromEntries(cases.map(item => [item.id, item.name]));
          const titles = Object.fromEntries(conversations.map(item => [item.id, item.title]));
          setNeeds({ state: 'ready', value: needsYou({ ...sources, conversations: titles }, day, caseNames) });
        }, () => { if (live()) setNeeds(kept); }),
      loadWeekDueDates(day).then(
        dates => { if (live()) setWeek({ state: 'ready', value: dates }); },
        () => { if (live()) setWeek(kept); },
      ),
      // The list is a help, not the page: when it cannot load, Início goes on without it, as the web's.
      loadOnboarding().then(state => { if (live()) setOnboarding(state); }, () => undefined),
    ]);
  }, [day]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refresh() {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  }

  const name = firstName(session?.user.name ?? '');
  const hello = `${greeting(now)}${name ? `, ${name}` : ''}`;
  const days = useMemo(() => (week.state === 'ready' ? weekStrip(week.value, day) : null), [week, day]);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: composing ? 'center' : 'flex-start', gap: 40, paddingHorizontal: 16, paddingTop: 32, paddingBottom: 40 }}
      // Always there, only turned off while writing: on Android, adding or removing it remounts the page and the field
      // with it, which would drop the keyboard at the first letter.
      refreshControl={<RefreshControl enabled={!composing} refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.brand} colors={[colors.brand]} />}>
      <View style={{ gap: 28 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 30, lineHeight: 33, letterSpacing: -0.9, textAlign: 'center' }}>{hello}</Text>
        {composer}
      </View>
      {composing ? null : (
        <>
          <Section title="Precisa de você">
            {needs.state === 'loading' ? <Quiet>Carregando o que precisa de você…</Quiet>
              : needs.state === 'failed' ? <Quiet alert>Não foi possível carregar os pendentes.</Quiet>
              : needs.value.length ? <NeedCards cards={needs.value} />
              : <Quiet>Nada precisa de você agora.</Quiet>}
          </Section>
          <WeekSummary days={days} failed={week.state === 'failed'} />
          <FirstSteps checklist={onboarding?.checklist ?? null} onChange={setOnboarding} />
        </>
      )}
    </ScrollView>
  );
}
