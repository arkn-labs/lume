"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { agendaCall } from "@/lib/agenda-client";
import { localDate } from "@/lib/calendar-days";
import type { AgendaActivity } from "@/lib/capabilities/agenda";
import { queryErrorMessage, useCapabilityQuery } from "@/lib/query/workspace-query";
import { localInstant } from "@/lib/typesafe/agenda-time";
import { clockTime, dayWord } from "@/components/agenda-rows";

type Section = (props: { title: string; add?: () => void; addLabel?: string; id?: string; children: ReactNode }) => ReactNode;
type Draft = { title: string; day: string; start: string; end: string; location: string; notes: string };

const SHOWN = 6;
const PAGE = 100;
const hourOf = (instant: string) => { const date = new Date(instant); return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; };
const draftOf = (meeting: AgendaActivity | null, today: string): Draft => meeting
  ? { title: meeting.title, day: localDate(new Date(meeting.startsAt!)), start: hourOf(meeting.startsAt!), end: hourOf(meeting.endsAt!), location: meeting.location ?? "", notes: meeting.notes }
  : { title: "", day: today, start: "09:00", end: "10:00", location: "", notes: "" };
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Reuniões in the case's column: the case's meetings from today on, nearest first. They are the
 * Agenda's meetings linked to this case, so one made here shows in the Agenda's grid and one made in
 * the Agenda for this case shows here. The Agenda belongs to the office, so a person who sees the case
 * as a guest of another office gets no section.
 */
export function CaseMeetings({ caseId, section }: { caseId: string; section: Section }) {
  const [today] = useState(() => localDate(new Date()));
  const [from] = useState(() => new Date(`${today}T00:00:00`).toISOString());
  const own = useCapabilityQuery("k5_vault_list_cases", {});
  const mine = Boolean(own.data?.cases.some(item => item.id === caseId));
  const query = useCapabilityQuery("k5_agenda_list_activities", { kind: "meeting", caseId, from, openOnly: true, limit: PAGE, offset: 0 }, { enabled: mine });
  const [editing, setEditing] = useState<AgendaActivity | "new" | null>(null);
  const [all, setAll] = useState(false);
  if (!mine) return null;
  const meetings = query.data?.activities ?? [];
  const shown = all ? meetings : meetings.slice(0, SHOWN);

  return <>
    {section({
      title: "Reuniões", id: "case-aside-meetings", addLabel: "Nova reunião", add: () => setEditing("new"), children: <>
        {query.error && !query.data ? <div className="flex flex-wrap items-center gap-2"><p role="alert" className="text-[13px] text-destructive">{queryErrorMessage(query.error, "Não foi possível carregar as reuniões.")}</p><Button variant="ghost" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button></div>
          : !query.data ? <p role="status" className="text-[13px] text-muted-foreground">Carregando reuniões…</p>
          : !meetings.length ? <p className="text-[13px] text-muted-foreground">Nenhuma reunião marcada.</p>
          : <ul className="flex flex-col">{shown.map(meeting => (
            <li key={meeting.id} className="relative -mx-2 flex min-h-9 min-w-0 flex-col justify-center rounded-md px-2 py-1 transition-colors duration-150 ease-(--ease) hover:bg-accent max-md:min-h-11">
              <button type="button" onClick={() => setEditing(meeting)}
                className="min-w-0 truncate text-left text-[13.5px] outline-none after:absolute after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring">{meeting.title}</button>
              <span className="truncate text-[12px] text-muted-foreground">
                {capitalized(dayWord(localDate(new Date(meeting.startsAt!)), today, { withDate: true }))}, {clockTime(meeting.startsAt!)} às {clockTime(meeting.endsAt!)}{meeting.location ? ` · ${meeting.location}` : ""}
              </span>
            </li>
          ))}</ul>}
        {meetings.length > SHOWN && <button type="button" onClick={() => setAll(value => !value)} className="self-start rounded-full px-1 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11">{all ? "Mostrar menos" : `Ver todas as ${meetings.length}`}</button>}
      </>,
    })}
    <CaseMeetingDialog caseId={caseId} meeting={editing === "new" ? null : editing} today={today} open={editing !== null}
      onOpenChange={open => { if (!open) setEditing(null); }} onSaved={() => { setEditing(null); void query.refetch(); }} />
  </>;
}

/** Creating or editing a meeting of the case: title, day, start and end, place or link, notes. */
function CaseMeetingDialog({ caseId, meeting, today, open, onOpenChange, onSaved }: {
  caseId: string; meeting: AgendaActivity | null; today: string; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(meeting, today));
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [creationKey, setCreationKey] = useState(() => crypto.randomUUID());
  const [seed, setSeed] = useState({ meeting, open });
  if (seed.meeting !== meeting || seed.open !== open) {
    setSeed({ meeting, open });
    if (open) { setDraft(draftOf(meeting, today)); setFailure(""); setCreationKey(crypto.randomUUID()); }
  }
  const set = (key: keyof Draft) => (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value });

  async function write(values: Record<string, unknown>) {
    setBusy(true); setFailure("");
    try {
      await agendaCall(meeting ? "k5_agenda_update_activity" : "k5_agenda_create_activity",
        meeting ? { activityId: meeting.id, version: meeting.version, ...values } : { kind: "meeting", caseId, idempotencyKey: creationKey, ...values });
      onSaved();
    } catch (error) { setFailure(error instanceof Error ? error.message : "Não foi possível salvar a reunião. Tente novamente."); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    let startsAt: string, endsAt: string;
    try { startsAt = localInstant(draft.day, draft.start, timeZone); endsAt = localInstant(draft.day, draft.end, timeZone); }
    catch (error) { setFailure(error instanceof Error ? error.message : "Informe uma data e um horário válidos."); return; }
    if (Date.parse(endsAt) <= Date.parse(startsAt)) { setFailure("O fim da reunião deve ser depois do início."); return; }
    await write({ title: draft.title.trim(), notes: draft.notes.trim(), location: draft.location.trim() || null, startsAt, endsAt });
  }

  return <Dialog open={open} onOpenChange={next => { if (!busy) onOpenChange(next); }}>
    <DialogContent className="sm:max-w-xl">
      <DialogHeader><DialogTitle>{meeting ? "Editar reunião" : "Nova reunião"}</DialogTitle><DialogDescription>Ela também aparece na Agenda.</DialogDescription></DialogHeader>
      <form aria-label={meeting ? "Editar reunião do caso" : "Nova reunião do caso"} onSubmit={save} className="grid gap-4">
        <div className="grid gap-1.5"><Label htmlFor="case-meeting-title">Título</Label><Input id="case-meeting-title" autoFocus required minLength={2} maxLength={180} value={draft.title} onChange={set("title")} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-1.5"><Label htmlFor="case-meeting-day">Data</Label><Input id="case-meeting-day" type="date" required min="1900-01-01" max="2100-12-31" value={draft.day} onChange={set("day")} /></div>
          <div className="grid gap-1.5"><Label htmlFor="case-meeting-start">Início</Label><Input id="case-meeting-start" type="time" required value={draft.start} onChange={set("start")} /></div>
          <div className="grid gap-1.5"><Label htmlFor="case-meeting-end">Fim</Label><Input id="case-meeting-end" type="time" required value={draft.end} onChange={set("end")} /></div>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="case-meeting-location">Local ou link</Label><Input id="case-meeting-location" maxLength={500} value={draft.location} onChange={set("location")} /></div>
        <div className="grid gap-1.5"><Label htmlFor="case-meeting-notes">Observações</Label><Textarea id="case-meeting-notes" maxLength={8000} value={draft.notes} onChange={set("notes")} /></div>
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
        <DialogFooter className="flex-wrap">
          {meeting && <Button type="button" variant="ghost" disabled={busy} onClick={() => void write({ status: "cancelled" })}>Desmarcar reunião</Button>}
          <Button type="submit" disabled={busy || draft.title.trim().length < 2}>{busy ? "Salvando…" : "Salvar reunião"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
