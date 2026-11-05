import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clockTime, dayMonth, localDate, statusWords, timeZoneLabel, type ActivityKind, type ActivityStatus, type AgendaActivity, type AgendaProposal } from '@k5/contracts/agenda';
import { operationOf, seedOf, type ReviewOperation } from '@/components/agenda/agenda-suggestions';
import { ChoiceField, type Option } from '@/components/choice-field';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { applyProposal, createActivity, getActivity, getProposal, listActivities, loadChoices, newIdempotencyKey, updateActivity, type ActivityInput, type AgendaChoices, type Choice } from '@/lib/agenda';
import { useColors } from '@/lib/theme';

const TITLE_MIN = 2;
const TITLE_MAX = 180;
const NOTES_MAX = 8000;
const kinds: Option[] = [{ value: 'task', label: 'Tarefa' }, { value: 'meeting', label: 'Reunião' }];
const statuses: Option[] = (Object.keys(statusWords) as ActivityStatus[]).map(value => ({ value, label: statusWords[value] }));
const operations: Option[] = [{ value: 'create', label: 'Criar atividade' }, { value: 'update', label: 'Alterar atividade existente' }];
const TARGETS = 100;
const SEARCH_DELAY_MS = 300;

type Form = {
  kind: ActivityKind; title: string; status: ActivityStatus; notes: string;
  /** dd/mm/aaaa, as a person types a date; a meeting's start and end days, a task's due day. */
  day: string; endDay: string; starts: string; ends: string;
  assigneeId: string; clientId: string; caseId: string;
};

const typed = (date: string) => (date ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}` : '');
const clock = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/** "05/11/2026" as "2026-11-05", or null when it is not a day of the calendar. */
function civilDate(text: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? localDate(date) : null;
}

/** A day and "14:30" as the instant in the phone's time zone, or null when the time is not one. */
function instant(date: string, time: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, Number(match[1]), Number(match[2])).toISOString();
}

function formOf(kind: ActivityKind, activity?: AgendaActivity): Form {
  const today = typed(localDate(new Date()));
  if (!activity) return { kind, title: '', status: 'pending', notes: '', day: today, endDay: today, starts: '09:00', ends: '10:00', assigneeId: '', clientId: '', caseId: '' };
  const start = activity.startsAt ? new Date(activity.startsAt) : null;
  const end = activity.endsAt ? new Date(activity.endsAt) : null;
  const day = start ? typed(localDate(start)) : typed(activity.dueOn ?? '');
  return {
    kind: activity.kind, title: activity.title, status: activity.status, notes: activity.notes,
    day, endDay: end ? typed(localDate(end)) : day || today,
    starts: start ? clock(start) : '09:00', ends: end ? clock(end) : '10:00',
    assigneeId: activity.assigneeId ?? '', clientId: activity.clientId ?? '', caseId: activity.caseId ?? '',
  };
}

/** The fields to send, or the sentence that says what to fix, in the words of the web's form. */
function payloadOf(form: Form): ActivityInput | string {
  const title = form.title.trim();
  if (title.length < TITLE_MIN) return `Informe um título com pelo menos ${TITLE_MIN} caracteres.`;
  const links = { assigneeId: form.assigneeId || null, clientId: form.clientId || null, caseId: form.caseId || null };
  const base = { kind: form.kind, title, status: form.status, notes: form.notes.trim(), ...links };
  if (form.kind === 'task') {
    if (!form.day.trim()) return { ...base, dueOn: null, startsAt: null, endsAt: null };
    const dueOn = civilDate(form.day);
    return dueOn ? { ...base, dueOn, startsAt: null, endsAt: null } : 'Informe a data como dd/mm/aaaa.';
  }
  const day = civilDate(form.day);
  const endDay = form.endDay === form.day ? day : civilDate(form.endDay);
  if (!day || !endDay) return 'Informe a data como dd/mm/aaaa.';
  const startsAt = instant(day, form.starts);
  const endsAt = instant(endDay, form.ends);
  if (!startsAt || !endsAt) return 'Informe os horários como 09:00.';
  if (Date.parse(endsAt) <= Date.parse(startsAt)) return 'O fim da reunião deve ser posterior ao início.';
  return { ...base, dueOn: null, startsAt, endsAt };
}

/** The links the form offers, with the one already chosen kept when the list no longer has it, as the web's selects. */
function linkOptions(choices: Choice[], current: string): Option[] {
  const options = choices.map(choice => ({ value: choice.id, label: choice.name }));
  const kept = current && !choices.some(choice => choice.id === current) ? [{ value: current, label: 'Vínculo anterior' }] : [];
  return [{ value: '', label: 'Sem vínculo' }, ...kept, ...options];
}

/** The activities a suggestion may change, with the one it names kept when the list does not reach it. */
function targetOptions(targets: AgendaActivity[], current: string, proposal: AgendaProposal): Option[] {
  const when = (target: AgendaActivity) => (target.startsAt ? `${dayMonth(localDate(new Date(target.startsAt)))} ${clockTime(target.startsAt)}` : target.dueOn ? dayMonth(target.dueOn) : 'Sem data');
  const options = targets.map(target => ({ value: target.id, label: `${target.title} · ${when(target)}` }));
  const kept = current && !targets.some(target => target.id === current) ? [{ value: current, label: proposal.payload.title || 'Atividade sugerida' }] : [];
  return [{ value: '', label: 'Selecione' }, ...kept, ...options];
}

/**
 * "Nova tarefa" or "Nova reunião" without an id, "Editar" with one: the web's form, with the situation as a menu
 * in place of the board, the date typed as dd/mm/aaaa and a meeting's times in the phone's time zone.
 * With a `sugestao`, it reviews what the Lume prepared: the fields start from the suggestion, a change first names
 * the activity it alters, and nothing is saved before Confirmar, through `proposals/apply`.
 */
export default function AgendaFormScreen() {
  const colors = useColors();
  // The modal reaches the foot of the screen on Android: the button stays above the phone's navigation bar.
  const { bottom } = useSafeAreaInsets();
  const { id, tipo, sugestao } = useLocalSearchParams<{ id?: string; tipo?: ActivityKind; sugestao?: string }>();
  const [activity, setActivity] = useState<AgendaActivity | null>(null);
  const [proposal, setProposal] = useState<AgendaProposal | null>(null);
  const [operation, setOperation] = useState<ReviewOperation>('create');
  const [targetId, setTargetId] = useState('');
  const [targets, setTargets] = useState<AgendaActivity[]>([]);
  const [targetQuery, setTargetQuery] = useState('');
  const [target, setTarget] = useState<AgendaActivity | null>(null);
  const [targetFailure, setTargetFailure] = useState('');
  const [choices, setChoices] = useState<AgendaChoices | null>(null);
  const [form, setForm] = useState<Form>(() => formOf(tipo === 'meeting' ? 'meeting' : 'task'));
  const [key, setKey] = useState(newIdempotencyKey);
  const [loadFailure, setLoadFailure] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    let live = true;
    Promise.all([loadChoices(), id ? getActivity(id) : Promise.resolve(null), sugestao ? getProposal(sugestao) : Promise.resolve(null)])
      .then(([loaded, found, suggested]) => {
        if (!live) return;
        setChoices(loaded);
        if (found) { setActivity(found); setForm(formOf(found.kind, found)); }
        if (suggested) { setProposal(suggested); setOperation(operationOf(suggested)); setTargetId(suggested.payload.activityId ?? ''); }
      })
      .catch(cause => { if (live) setLoadFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir o formulário.'); });
    return () => { live = false; };
  }, [id, sugestao]);

  // A change lists the activities it may alter, as the web: the server searches by name, a hundred at a time.
  const changing = Boolean(proposal) && operation === 'update';
  useEffect(() => {
    if (!changing) return;
    let live = true;
    const timer = setTimeout(() => {
      const query = targetQuery.trim();
      listActivities({ ...(query ? { query } : {}), limit: TARGETS, offset: 0 }).then(page => { if (live) setTargets(page.activities); })
        .catch(() => { if (live) setTargetFailure('Não foi possível buscar atividades.'); });
    }, SEARCH_DELAY_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [changing, targetQuery]);

  // The fields start again from the suggestion each time the operation or the activity it changes is chosen.
  useEffect(() => {
    if (!proposal) return;
    setTarget(null);
    setTargetFailure('');
    if (operation === 'create') { const seed = seedOf(proposal); setForm(formOf(seed.kind, seed)); return; }
    if (!targetId) return;
    let live = true;
    getActivity(targetId).then(base => {
      if (!live) return;
      if (proposal.payload.activityId === base.id && proposal.payload.version !== base.version) {
        setTargetFailure('A atividade mudou desde a sugestão. Descreva novamente a alteração desejada.');
        return;
      }
      const seed = seedOf(proposal, base);
      setTarget(base);
      setForm(formOf(seed.kind, seed));
    }).catch(cause => { if (live) setTargetFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível abrir a atividade.'); });
    return () => { live = false; };
  }, [proposal, operation, targetId]);

  // Any change makes a new key, as the web's form: a retry of the same fields reuses it, so the server keeps one copy.
  function set<K extends keyof Form>(field: K, value: Form[K]) {
    setForm(current => ({ ...current, [field]: value, ...(field === 'day' && current.endDay === current.day ? { endDay: value as string } : {}) }));
    setKey(newIdempotencyKey());
  }

  async function submit() {
    const payload = payloadOf(form);
    if (typeof payload === 'string') return setFailure(payload);
    setBusy(true);
    setFailure('');
    try {
      if (proposal) await applyProposal(proposal, payload, changing ? target ?? undefined : undefined);
      else if (activity) await updateActivity(activity, payload, key);
      else await createActivity(payload, key);
      router.back();
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível salvar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const noun = form.kind === 'meeting' ? 'reunião' : 'tarefa';
  const title = <Stack.Screen options={{ title: sugestao ? 'Revisar sugestão' : `${id ? 'Editar' : 'Nova'} ${noun}` }} />;
  if (loadFailure) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        {title}
        <Text accessibilityRole="alert" style={{ color: colors.foreground, fontSize: 16 }}>{loadFailure}</Text>
      </View>
    );
  }
  if (!choices || (id && !activity) || (sugestao && !proposal)) return <>{title}<ActivityIndicator accessibilityLabel="Abrindo o formulário…" color={colors.brand} style={{ flex: 1, backgroundColor: colors.background }} /></>;
  const spansDays = form.kind === 'meeting' && form.endDay !== form.day;
  const applied = proposal?.status === 'applied';
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background }}>
      {title}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
        {proposal ? (
          <View style={{ gap: 18 }}>
            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Confira todos os campos. A atividade só será salva ao confirmar.</Text>
              <Text style={{ color: colors.foreground, fontSize: 15 }}>{proposal.message}</Text>
              {proposal.questions.map(question => <Text key={question} style={{ color: colors.mutedForeground, fontSize: 14 }}>{question}</Text>)}
            </View>
            <ChoiceField label="Operação" value={operation} options={operations} onChange={value => setOperation(value as ReviewOperation)} />
            {changing ? (
              <View style={{ gap: 6 }}>
                <TextField label="Buscar atividade" value={targetQuery} onChangeText={setTargetQuery} autoCorrect={false} returnKeyType="search" />
                <ChoiceField label="Atividade que será alterada" value={targetId} options={targetOptions(targets, targetId, proposal)} onChange={setTargetId} />
                <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Até {TARGETS} resultados; refine a busca para localizar outra atividade.</Text>
              </View>
            ) : null}
            {targetFailure ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14 }}>{targetFailure}</Text> : null}
          </View>
        ) : null}
        {changing && !target ? null : <>
          <TextField label="Título" value={form.title} onChangeText={value => set('title', value)} maxLength={TITLE_MAX} autoFocus={!id && !proposal} />
          {!id && !changing ? <ChoiceField label="Tipo" value={form.kind} options={kinds} onChange={value => set('kind', value as ActivityKind)} /> : null}
          <ChoiceField label="Situação" value={form.status} options={statuses} onChange={value => set('status', value as ActivityStatus)} />
          {form.kind === 'task' ? (
            <TextField label="Data (opcional)" value={form.day} onChangeText={value => set('day', value)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" />
          ) : (
            <View style={{ gap: 14 }}>
              <TextField label={spansDays ? 'Data do início' : 'Data'} value={form.day} onChangeText={value => set('day', value)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" />
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}><TextField label="Início" value={form.starts} onChangeText={value => set('starts', value)} placeholder="09:00" maxLength={5} keyboardType="numbers-and-punctuation" /></View>
                <View style={{ flex: 1 }}><TextField label="Fim" value={form.ends} onChangeText={value => set('ends', value)} placeholder="10:00" maxLength={5} keyboardType="numbers-and-punctuation" /></View>
              </View>
              {spansDays ? <TextField label="Data do fim" value={form.endDay} onChangeText={value => set('endDay', value)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" /> : null}
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{timeZoneLabel(timeZone)}</Text>
            </View>
          )}
          <ChoiceField label="Responsável" value={form.assigneeId} options={linkOptions(choices.members, form.assigneeId)} onChange={value => set('assigneeId', value)} />
          <ChoiceField label="Cliente" value={form.clientId} options={linkOptions(choices.clients, form.clientId)} onChange={value => set('clientId', value)} />
          <ChoiceField label="Caso do Cofre" value={form.caseId} options={linkOptions(choices.cases, form.caseId)} onChange={value => set('caseId', value)} />
          <TextField label="Observações" value={form.notes} onChangeText={value => set('notes', value)} maxLength={NOTES_MAX}
            multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
          {failure ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 14 }}>{failure}</Text> : null}
          {applied ? <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Esta sugestão já foi confirmada.</Text>
            : <PrimaryButton label={proposal ? 'Confirmar' : 'Salvar'} busyLabel="Salvando…" busy={busy} onPress={() => void submit()} />}
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
