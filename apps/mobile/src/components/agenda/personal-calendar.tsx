import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choices } from '@/components/choice-field';
import { ConnectionNotice } from '@/components/google/connection-notice';
import { Icon } from '@/components/icon';
import { ActionResult, QuietButton } from '@/components/portal/portal-kit';
import {
  eventWhen, getStatus, googleError, listCalendars, listEvents, listSharedEvents, moduleReady, selectCalendars, syncCalendars, syncLabels,
  type Calendar, type GoogleStatus, type PersonalEvent, type SharedEvent,
} from '@/lib/google';
import { useColors } from '@/lib/theme';
import { AlertText } from '@/components/alert-text';
import { GoogleEventEditor, type EditorTarget } from './google-event-editor';
import { writableCalendars } from '@/lib/google-event';

type Section = 'mine' | 'shared';
const sections: { value: Section; label: string }[] = [{ value: 'mine', label: 'Minha agenda' }, { value: 'shared', label: 'Compartilhados com o escritório' }];

const glyphs = { event: { ios: 'calendar', android: 'calendar_today' }, shared: { ios: 'person.2', android: 'group' } } as const;

function Lead({ name }: { name: keyof typeof glyphs }) {
  const colors = useColors();
  return <View style={{ width: 36, paddingTop: 2 }}><Icon name={glyphs[name]} color={colors.mutedForeground} /></View>;
}

/** An event of the day as the web's row: the title, when and in which calendar, the sync problem, and "Abrir reunião". */
function EventRow({ event, onOpen }: { event: PersonalEvent; onOpen: () => void }) {
  const colors = useColors();
  const detail = [eventWhen(event), event.calendarName, event.location].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 10 }}>
      <Lead name="event" />
      <View style={{ flex: 1, gap: 2 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${event.title || 'Sem título'}, ${detail}`} onPress={onOpen} hitSlop={4}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{event.title || 'Sem título'}</Text>
        </Pressable>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{detail}</Text>
        {event.syncState !== 'synced' ? <Text style={{ color: colors.destructive, fontSize: 13 }}>{syncLabels[event.syncState]}{event.syncError ? ` · ${event.syncError}` : ''}</Text> : null}
        {event.meetingUrl ? <QuietButton bare label="Abrir reunião" onPress={() => void Linking.openURL(event.meetingUrl!)} /> : null}
      </View>
    </View>
  );
}

function SharedRow({ event }: { event: SharedEvent }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 10 }}>
      <Lead name="shared" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{event.title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{[eventWhen(event), event.ownerName, event.location].filter(Boolean).join(' · ')}</Text>
        {event.notes ? <Text style={{ color: colors.foreground, fontSize: 14, marginTop: 4 }}>{event.notes}</Text> : null}
      </View>
    </View>
  );
}

/** A read-only calendar's event: its fields to read, as the web's dialog shows them without Salvar. */
function EventSheet({ event, onClose }: { event: PersonalEvent | null; onClose: () => void }) {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();
  const guests = event?.attendees.filter(item => !item.self && !item.organizer).map(item => item.email).join(', ');
  const fields = event ? [
    { label: 'Quando', value: eventWhen(event) }, { label: 'Calendário', value: event.calendarName }, { label: 'Local', value: event.location },
    { label: 'Descrição', value: event.description }, { label: 'Convidados', value: guests ?? '' }, { label: 'Fuso horário', value: event.timeZone ?? '' },
  ].filter(item => item.value) : [];
  return (
    <Modal visible={Boolean(event)} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityRole="button" accessibilityLabel="Fechar" importantForAccessibility="no" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} />
      <View style={{ maxHeight: '80%', backgroundColor: colors.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: bottom + 16, gap: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 18, fontWeight: '600' }}>{event?.title || 'Sem título'}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>Este calendário permite somente leitura.</Text>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
          {fields.map(item => (
            <View key={item.label} style={{ gap: 2 }}>
              <Text style={{ color: colors.foreground, fontSize: 14, fontWeight: '600' }}>{item.label}</Text>
              <Text selectable style={{ color: colors.mutedForeground, fontSize: 14 }}>{item.value}</Text>
            </View>
          ))}
        </ScrollView>
        {event?.meetingUrl ? <QuietButton label="Abrir reunião" onPress={() => void Linking.openURL(event.meetingUrl!)} /> : null}
        {event?.htmlLink ? <QuietButton label="Abrir no Google Calendar" onPress={() => void Linking.openURL(event.htmlLink!)} /> : null}
        <QuietButton bare label="Fechar" onPress={onClose} />
      </View>
    </Modal>
  );
}

/**
 * The Agenda's "Google pessoal", as the web's CalendarPanel: the person's own Google events of the chosen day, or the
 * ones colleagues shared with the office; Atualizar, Sincronizar, which calendars the Lume reads, and Novo evento.
 * An event of an editable calendar opens the editor; one of a read-only calendar opens to read.
 */
export function PersonalCalendar({ day }: { day: string }) {
  const colors = useColors();
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [selection, setSelection] = useState<string[]>([]);
  const [events, setEvents] = useState<PersonalEvent[]>([]);
  const [shared, setShared] = useState<SharedEvent[]>([]);
  const [section, setSection] = useState<Section>('mine');
  const [opened, setOpened] = useState<PersonalEvent | null>(null);
  const [editing, setEditing] = useState<EditorTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [loadFailures, setLoadFailures] = useState<Record<Section, string>>({ mine: '', shared: '' });
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const enabled = moduleReady(status, 'calendar');
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    let active = true;
    getStatus().then(found => { if (active) setStatus(found); })
      .catch(cause => { if (active) { setFailure(googleError(cause, 'Não foi possível carregar a Agenda Google.')); setLoading(false); } });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    listCalendars().then(found => { if (active) { setCalendars(found); setSelection(found.filter(item => item.selected).map(item => item.id)); } })
      .catch(cause => { if (active) setFailure(googleError(cause, 'Não foi possível carregar os calendários.')); });
    return () => { active = false; };
  }, [enabled, revision]);

  useEffect(() => {
    if (!status) return;
    let active = true;
    setLoading(true); setFailure(''); setLoadFailures({ mine: '', shared: '' }); setEvents([]); setShared([]);
    // Each section loads on its own, so one that fails does not blank the other.
    Promise.allSettled([enabled ? listEvents(day) : Promise.resolve([]), listSharedEvents(day)]).then(([mine, office]) => {
      if (!active) return;
      if (mine.status === 'fulfilled') setEvents(mine.value);
      if (office.status === 'fulfilled') setShared(office.value);
      setLoadFailures({
        mine: mine.status === 'rejected' ? googleError(mine.reason, 'Não foi possível carregar seus eventos.') : '',
        shared: office.status === 'rejected' ? googleError(office.reason, 'Não foi possível carregar os eventos do escritório.') : '',
      });
      setLoading(false);
    });
    return () => { active = false; };
  }, [status, enabled, day]);

  const canCreate = writableCalendars(calendars).length > 0;
  const open = (event: PersonalEvent) => (event.readOnly ? setOpened(event) : setEditing({ kind: 'edit', event }));
  const done = (text: string) => { setEditing(null); setFailure(''); setNotice(text); refresh(); };

  async function act(work: () => Promise<string>) {
    setBusy(true); setFailure(''); setNotice('');
    try {
      setNotice(await work());
      refresh();
    } catch (cause) {
      setFailure(googleError(cause, 'Não foi possível concluir a ação.'));
    } finally {
      setBusy(false);
    }
  }
  const saveSelection = () => act(async () => { setCalendars(await selectCalendars(selection)); return 'Calendários selecionados. A sincronização foi solicitada.'; });
  const sync = () => act(async () => { await syncCalendars(); return 'Sincronização solicitada. Os eventos aparecerão após a atualização.'; });
  const toggle = (id: string) => setSelection(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]));

  if (!status) {
    return failure ? (
      <View style={{ gap: 12 }}>
        <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText>
        <QuietButton label="Tentar novamente" onPress={refresh} />
      </View>
    ) : <Text accessibilityRole="progressbar" style={{ color: colors.mutedForeground, fontSize: 14 }}>Carregando Agenda Google…</Text>;
  }

  const empty = (text: string) => <Text style={{ color: colors.mutedForeground, fontSize: 14, paddingVertical: 12 }}>{text}</Text>;
  let body;
  if (section === 'mine' && !enabled) body = <ConnectionNotice status={status} module="calendar" />;
  else if (loading) body = <ActivityIndicator accessibilityLabel="Carregando eventos…" color={colors.brand} />;
  else if (loadFailures[section]) body = <AlertText style={{ color: colors.destructive, fontSize: 14, paddingVertical: 12 }}>{loadFailures[section]}</AlertText>;
  else if (section === 'shared') body = shared.length ? shared.map(item => <SharedRow key={item.id} event={item} />) : empty('Nenhum evento foi compartilhado com o escritório neste dia.');
  else body = events.length ? events.map(item => <EventRow key={`${item.id}:${item.occurrenceStart ?? ''}`} event={item} onOpen={() => open(item)} />) : empty('Nenhum evento pessoal para este dia.');

  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Choices label="Agendas pessoais" value={section} options={sections} onChange={setSection} />
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <QuietButton bare label="Atualizar" disabled={busy} onPress={refresh} />
        {section === 'mine' && enabled ? <QuietButton bare label="Sincronizar" disabled={busy} onPress={() => void sync()} /> : null}
        {section === 'mine' && enabled && canCreate ? <QuietButton bare label="Novo evento" disabled={busy} onPress={() => setEditing({ kind: 'new', day })} /> : null}
      </View>
      <ActionResult error={failure} notice={notice} />
      {section === 'mine' && enabled ? (
        <View accessibilityLabel="Calendários Google" style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Calendários</Text>
            <QuietButton bare label="Salvar seleção" disabled={busy} onPress={() => void saveSelection()} />
          </View>
          {calendars.length === 0 ? empty('Nenhum calendário carregado. Sincronize para buscar os calendários da sua conta.') : calendars.map(calendar => {
            const checked = selection.includes(calendar.id);
            const state = calendar.readOnly ? 'Somente leitura' : calendar.syncState === 'error' ? 'Erro de sincronização' : calendar.selected ? 'Selecionado' : 'Não selecionado';
            return (
              <Pressable key={calendar.id} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={`${calendar.summary}, ${state}`} onPress={() => toggle(calendar.id)}
                style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: pressed ? colors.accent : 'transparent' })}>
                <Text style={{ color: checked ? colors.brandInk : colors.mutedForeground, fontSize: 20 }}>{checked ? '☑' : '☐'}</Text>
                <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 15 }}>{calendar.summary}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{state}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View>{body}</View>
      <EventSheet event={opened} onClose={() => setOpened(null)} />
      {editing ? <GoogleEventEditor target={editing} calendars={calendars} onClose={() => setEditing(null)} onDone={done} /> : null}
    </View>
  );
}
