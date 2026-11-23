import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, ScrollView, Switch, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChoiceField } from '@/components/choice-field';
import { GoogleCancelled, useGoogleAction } from '@/components/google/use-google-action';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { AlertText } from '@/components/alert-text';
import { googleError, newGoogleKey, type Calendar, type PersonalEvent } from '@/lib/google';
import {
  blankDraft, changesOf, draftOf, eventZone, fieldsOf, occurrenceOf, scopes, writableCalendars, writeNotice, type EventDraft, type EventScope, type EventWrite,
} from '@/lib/google-event';
import { useColors } from '@/lib/theme';

const TITLE_MAX = 500;
const DESCRIPTION_MAX = 8000;
const LOCATION_MAX = 500;

/** What the editor opens on: a new event of the day, or one of the person's editable events. */
export type EditorTarget = { kind: 'new'; day: string } | { kind: 'edit'; event: PersonalEvent };

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <Text style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

/**
 * The web's "Novo evento pessoal" / "Evento pessoal" dialog (components/google/calendar-panel.tsx): the event's fields,
 * the calendar for a new one, "Aplicar a" for a recurring one, and Cancelar evento. A write the office's rules hold
 * for confirmation opens the same confirmation as the e-mail. `onDone` gets the notice to show under the list.
 */
export function GoogleEventEditor({ target, calendars, onClose, onDone }: {
  target: EditorTarget; calendars: Calendar[]; onClose: () => void; onDone: (notice: string) => void;
}) {
  const colors = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const { run, sheet } = useGoogleAction();
  const writable = writableCalendars(calendars);
  const event = target.kind === 'edit' ? target.event : null;
  const [draft, setDraft] = useState<EventDraft>(() => (event ? draftOf(event, calendars) : blankDraft(target.kind === 'new' ? target.day : '', writable[0]?.id ?? '', calendars)));
  // A retry of the same fields reuses the key, so the server keeps one copy; any change makes a new one.
  const [key, setKey] = useState(newGoogleKey);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  function set<K extends keyof EventDraft>(field: K, value: EventDraft[K]) {
    setDraft(current => ({
      ...current, [field]: value,
      ...(field === 'startDay' && current.endDay === current.startDay ? { endDay: value as string } : {}),
      // Another calendar brings its own zone, unless the person already typed one.
      ...(field === 'calendarId' && current.timeZone === eventZone(calendars, current.calendarId) ? { timeZone: eventZone(calendars, value as string) } : {}),
    }));
    setKey(newGoogleKey());
    setFailure('');
  }

  async function write(work: () => Promise<string | null>) {
    setBusy(true); setFailure('');
    try {
      const notice = await work();
      if (notice !== null) onDone(notice);
    } catch (cause) {
      if (!(cause instanceof GoogleCancelled)) setFailure(googleError(cause, 'Não foi possível salvar o evento. Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  const save = () => write(async () => {
    const fields = fieldsOf(draft);
    if (typeof fields === 'string') { setFailure(fields); return null; }
    if (!event) {
      const saved = await run<EventWrite>('event-create', { ...fields, calendarId: draft.calendarId, addMeet: draft.addMeet, idempotencyKey: key });
      return writeNotice(saved, 'Evento criado no Google.');
    }
    const changes = changesOf(event, fields, calendars);
    if (!Object.keys(changes).length) { onClose(); return null; }
    const saved = await run<EventWrite>('event-update', { eventId: event.id, version: event.version, scope: draft.scope, ...occurrenceOf(event, draft.scope), changes, idempotencyKey: key });
    return writeNotice(saved, 'Evento atualizado no Google.');
  });

  const cancelEvent = () => {
    if (!event) return;
    Alert.alert('Cancelar evento', 'O evento será cancelado na sua agenda Google, e os convidados serão avisados pelo Google.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Cancelar evento', style: 'destructive', onPress: () => void write(async () => {
        const saved = await run<EventWrite>('event-cancel', { eventId: event.id, version: event.version, scope: draft.scope, ...occurrenceOf(event, draft.scope), idempotencyKey: newGoogleKey() });
        return writeNotice(saved, 'Evento cancelado no Google.', 'O Lume está verificando o cancelamento no Google.');
      }) },
    ]);
  };

  const close = () => { if (!busy) onClose(); };
  const dayField = (label: string, field: 'startDay' | 'endDay' | 'startDate' | 'endDate') => (
    <TextField label={label} value={draft[field]} onChangeText={value => set(field, value)} placeholder="dd/mm/aaaa" maxLength={10} keyboardType="numbers-and-punctuation" />
  );
  const timeField = (label: string, field: 'startTime' | 'endTime', placeholder: string) => (
    <TextField label={label} value={draft[field]} onChangeText={value => set(field, value)} placeholder={placeholder} maxLength={5} keyboardType="numbers-and-punctuation" />
  );

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.background, paddingTop: top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 18, fontWeight: '600' }}>{event ? 'Evento pessoal' : 'Novo evento pessoal'}</Text>
          <QuietButton bare label="Fechar" disabled={busy} onPress={close} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 16 + bottom, gap: 18 }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>As alterações serão feitas na sua conta Google.</Text>
          {event ? null : (
            <ChoiceField label="Calendário" value={draft.calendarId} options={writable.map(item => ({ value: item.id, label: item.summary }))} onChange={value => set('calendarId', value)} />
          )}
          <TextField label="Título" value={draft.title} onChangeText={value => set('title', value)} maxLength={TITLE_MAX} autoFocus={!event} />
          <TextField label="Descrição" value={draft.description} onChangeText={value => set('description', value)} maxLength={DESCRIPTION_MAX}
            multiline style={{ minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }} />
          <TextField label="Local" value={draft.location} onChangeText={value => set('location', value)} maxLength={LOCATION_MAX} />
          <Toggle label="Dia inteiro" value={draft.allDay} onChange={value => set('allDay', value)} />
          {draft.allDay ? (
            <View style={{ gap: 14 }}>
              {dayField('Dia inicial', 'startDate')}
              {dayField('Dia final exclusivo', 'endDate')}
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 3 }}>{dayField('Data do início', 'startDay')}</View>
                <View style={{ flex: 2 }}>{timeField('Início', 'startTime', '09:00')}</View>
              </View>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 3 }}>{dayField('Data do fim', 'endDay')}</View>
                <View style={{ flex: 2 }}>{timeField('Fim', 'endTime', '10:00')}</View>
              </View>
            </View>
          )}
          <TextField label="Fuso horário IANA" value={draft.timeZone} onChangeText={value => set('timeZone', value)} autoCapitalize="none" autoCorrect={false} />
          <TextField label="Repetição (uma regra por linha)" value={draft.recurrence} onChangeText={value => set('recurrence', value)} placeholder="RRULE:FREQ=WEEKLY;BYDAY=MO"
            autoCapitalize="characters" autoCorrect={false} multiline style={{ minHeight: 64, textAlignVertical: 'top', paddingTop: 12 }} />
          <TextField label="Convidados (e-mails separados por vírgula)" value={draft.attendees} onChangeText={value => set('attendees', value)}
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
          {event ? null : <Toggle label="Criar link do Google Meet" value={draft.addMeet} onChange={value => set('addMeet', value)} />}
          {event?.recurring ? <ChoiceField label="Aplicar a" value={draft.scope} options={scopes} onChange={value => set('scope', value as EventScope)} /> : null}
          {event?.htmlLink ? <QuietButton bare label="Abrir no Google Calendar" onPress={() => void Linking.openURL(event.htmlLink!)} /> : null}
          {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
          <PrimaryButton label={event ? 'Salvar alterações' : 'Criar evento'} busyLabel="Salvando…" busy={busy} disabled={!event && !draft.calendarId} onPress={() => void save()} />
          {event ? <QuietButton label="Cancelar evento" disabled={busy} onPress={cancelEvent} /> : null}
        </ScrollView>
        {sheet}
      </KeyboardAvoidingView>
    </Modal>
  );
}
