'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { addPlainDays, zonedDateTimeInput, zonedDayBounds, zonedIso } from '@/lib/typesafe/agenda-time';
import type { CapabilityOutput } from '@/lib/capabilities/contracts';
import { selectStyle } from '@/lib/agenda-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ArrowsClockwiseIcon, CalendarBlankIcon, CaretDownIcon, PlusIcon, UsersIcon } from '@/components/ui/icons';
import { ChoiceGroup } from '@/components/canvas/canvas-controls';
import { Hint } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { googleCall, GoogleConnectionNotice, type GoogleStatus, useGoogleAction } from './client';

const quiet = 'h-[30px] text-[13px] text-muted-foreground max-md:h-11';
const row = '-mx-3 flex flex-wrap items-start gap-3 rounded-md px-3 py-2 transition-colors duration-150 ease-(--ease) hover:bg-accent';
const fieldLabel = 'text-xs font-normal text-muted-foreground';

type Calendar = CapabilityOutput<'k5_calendar_list_calendars'>['calendars'][number];
type Event = CapabilityOutput<'k5_calendar_list_events'>['events'][number];
type Shared = CapabilityOutput<'k5_calendar_list_shared'>['events'][number];
type Scope = 'occurrence' | 'following' | 'series';
type Draft = {
  calendarId:string; title:string; description:string; location:string; allDay:boolean;
  startsAt:string; endsAt:string; startDate:string; endDate:string; timeZone:string;
  recurrence:string; attendees:string; addMeet:boolean; scope:Scope;
};
type Edit = { event: Event | null; draft: Draft };
const errorText=(error:unknown)=>error instanceof Error?error.message:'Não foi possível concluir a ação.';
const zoneNow=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'America/Sao_Paulo';
const nextDay=(day:string)=>addPlainDays(day,1);
const localInput=(instant:string|null,zone:string)=>zonedDateTimeInput(instant,zone);
const zoned=(local:string,zone:string)=>zonedIso(local,zone);
const bounds=(day:string,zone:string)=>zonedDayBounds(day,zone);
function blank(day:string,zone:string,calendarId:string):Draft {
  return {calendarId,title:'',description:'',location:'',allDay:false,startsAt:`${day}T09:00`,endsAt:`${day}T10:00`,
    startDate:day,endDate:nextDay(day),timeZone:zone,recurrence:'',attendees:'',addMeet:false,scope:'series'};
}
function fromEvent(event:Event):Draft {
  const zone=event.timeZone||zoneNow();
  return {calendarId:event.calendarId,title:event.title,description:event.description,location:event.location,allDay:event.allDay,
    startsAt:localInput(event.startsAt,zone),endsAt:localInput(event.endsAt,zone),
    startDate:event.startDate||'',endDate:event.endDate||'',timeZone:zone,recurrence:event.recurrence.join('\n'),
    attendees:event.attendees.filter(a=>!a.self&&!a.organizer).map(a=>a.email).join(', '),addMeet:false,
    scope:event.recurring&&event.occurrenceStart?'occurrence':'series'};
}
const parseLines=(value:string)=>value.split(/[\r\n]+/).map(x=>x.trim()).filter(Boolean);
const parseEmails=(value:string)=>value.split(/[;,\n]+/).map(x=>x.trim()).filter(Boolean).map(email=>({email,optional:false}));
const detail=(event:Event)=>event.allDay
  ? `${event.startDate} até ${event.endDate} (fim exclusivo)`
  : `${new Date(event.startsAt!).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})} até ${new Date(event.endsAt!).toLocaleString('pt-BR',{timeStyle:'short'})}`;
const syncLabels:Record<Event['syncState'],string>={
  synced:'Sincronizado',pending_push:'Enviando ao Google',conflict:'Conflito para revisar',
  remote_deleted:'Removido no Google',permission_lost:'Permissão removida',failed:'Falha de sincronização',
};
const synced='Pedido enviado ao Google. Os eventos chegam em até 1 minuto.';

export function CalendarPanel({day,initialEventId}:{day:string;initialEventId?:string}) {
  const {run,approvalDialog}=useGoogleAction();
  const [status,setStatus]=useState<GoogleStatus|null>(null);
  const [calendars,setCalendars]=useState<Calendar[]>([]);
  const [selection,setSelection]=useState<string[]>([]);
  const [events,setEvents]=useState<Event[]>([]);
  const [shared,setShared]=useState<Shared[]>([]);
  const [section,setSection]=useState<'mine'|'shared'>('mine');
  const [edit,setEdit]=useState<Edit|null>(null);
  const [sharing,setSharing]=useState<Event|null>(null);
  const [shareFields,setShareFields]=useState({title:'',notes:'',location:''});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  // Unsaved checkbox changes survive the re-reads that follow a sync.
  const edited=useRef(false);
  const followUps=useRef<number[]>([]);
  const zone=zoneNow();
  const enabled=Boolean(status?.configured&&status.modules.some(m=>m.module==='calendar'&&m.rolledOut&&m.enabledByOffice&&m.granted));
  const refresh=useCallback(()=>setRevision(value=>value+1),[]);
  // Google jobs run every minute: read again while a requested sync is likely landing.
  const followUp=useCallback(()=>{
    for(const timer of followUps.current)window.clearTimeout(timer);
    followUps.current=[20_000,45_000,75_000].map(delay=>window.setTimeout(refresh,delay));
  },[refresh]);
  useEffect(()=>()=>{for(const timer of followUps.current)window.clearTimeout(timer);},[]);
  useEffect(()=>{
    let active=true;
    googleCall<GoogleStatus>('status').then(value=>{if(active)setStatus(value);})
      .catch(error=>{if(active)setFailure(errorText(error));})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    googleCall<CapabilityOutput<'k5_calendar_list_calendars'>>('calendars').then(value=>{
      if(active){setCalendars(value.calendars);setSelection(current=>edited.current?current:value.calendars.filter(c=>c.selected).map(c=>c.id));}
    }).catch(error=>{if(active)setFailure(errorText(error));});
    return()=>{active=false;};
  },[enabled,revision]);
  useEffect(()=>{
    if(!day)return;
    let active=true;
    async function load(){
      setLoading(true);setFailure('');
      try{
        const window=bounds(day,zone);
        const [privateRows,sharedRows]=await Promise.all([
          enabled?googleCall<CapabilityOutput<'k5_calendar_list_events'>>('events',{...window,limit:500})
            :Promise.resolve({events:[] as Event[]}),
          googleCall<CapabilityOutput<'k5_calendar_list_shared'>>('shared-events',{...window,limit:500}),
        ]);
        if(active){setEvents(privateRows.events);setShared(sharedRows.events);}
      }catch(error){if(active)setFailure(errorText(error));}
      finally{if(active)setLoading(false);}
    }
    void load();
    return()=>{active=false;};
  },[enabled,day,zone,revision]);
  useEffect(()=>{
    if(!enabled||!initialEventId)return;
    let active=true;
    googleCall<CapabilityOutput<'k5_calendar_get_event'>>('event',{eventId:initialEventId})
      .then(value=>{if(active)setEdit({event:value.event,draft:fromEvent(value.event)});})
      .catch(error=>{if(active)setFailure(errorText(error));});
    return()=>{active=false;};
  },[enabled,initialEventId]);
  const perform=useCallback(async<T,>(operation:Parameters<typeof run>[0],input:Record<string,unknown>)=>{
    setBusy(true);setFailure('');setNotice('');
    try{
      const value=await run<T>(operation,input);
      refresh();
      return value;
    }catch(error){
      if(!(error instanceof Error&&'code' in error&&error.code==='CANCELLED'))setFailure(errorText(error));
      return null;
    }finally{setBusy(false);}
  },[run,refresh]);
  async function select() {
    setBusy(true);setFailure('');
    try{
      const value=await googleCall<CapabilityOutput<'k5_calendar_select_calendars'>>('calendars-select',{calendarIds:selection});
      edited.current=false;setCalendars(value.calendars);setSelection(value.calendars.filter(c=>c.selected).map(c=>c.id));
      setNotice(synced);refresh();followUp();
    }catch(error){setFailure(errorText(error));}
    finally{setBusy(false);}
  }
  /** Atualizar: with the calendar connected, asks Google again (calendar list and selected calendars), then re-reads. */
  async function update() {
    if(section==='shared'||!enabled){refresh();return;}
    setBusy(true);setFailure('');setNotice('');
    try{await googleCall('calendar-sync');setNotice(synced);refresh();followUp();}
    catch(error){setFailure(errorText(error));}
    finally{setBusy(false);}
  }
  function startNew() {
    const first=calendars.find(c=>c.selected&&!c.readOnly);
    if(first)setEdit({event:null,draft:blank(day,zone,first.id)});
  }
  function changeDraft<K extends keyof Draft>(key:K,value:Draft[K]) {
    setEdit(current=>current?{...current,draft:{...current.draft,[key]:value}}:null);
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!edit)return;
    if(edit.event?.readOnly){setFailure('Este evento permite somente leitura.');return;}
    const {draft}=edit;
    let startsAt:string|null=null,endsAt:string|null=null;
    try{
      if(!draft.allDay){startsAt=zoned(draft.startsAt,draft.timeZone);endsAt=zoned(draft.endsAt,draft.timeZone);}
    }catch{setFailure('Horário inexistente ou ambíguo neste fuso. Confira início e fim.');return;}
    const fields={title:draft.title,description:draft.description,location:draft.location,allDay:draft.allDay,
      startsAt,endsAt,startDate:draft.allDay?draft.startDate:null,endDate:draft.allDay?draft.endDate:null,
      timeZone:draft.timeZone,recurrence:parseLines(draft.recurrence),attendees:parseEmails(draft.attendees)};
    if(!edit.event){
      const saved=await perform<CapabilityOutput<'k5_calendar_create_event'>>('event-create',
        {...fields,calendarId:draft.calendarId,addMeet:draft.addMeet});
      if(saved){setEdit(null);setNotice(saved.operation.status==='succeeded'?'Evento criado no Google.':'A Justisia está verificando o resultado no Google.');}
      return;
    }
    const original=edit.event;
    const changes:Record<string,unknown>={};
    for(const key of ['title','description','location','allDay','startsAt','endsAt','startDate','endDate','timeZone','recurrence','attendees'] as const){
      const before=key==='attendees'?original.attendees.filter(a=>!a.self&&!a.organizer).map(a=>({email:a.email,optional:a.optional}))
        :original[key];
      const sameInstant=(key==='startsAt'||key==='endsAt')&&typeof before==='string'&&typeof fields[key]==='string'
        &&Date.parse(before)===Date.parse(fields[key] as string);
      const sameZone=key==='timeZone'&&!original.timeZone&&fields.timeZone===zone;
      if(!sameInstant&&!sameZone&&JSON.stringify(fields[key])!==JSON.stringify(before))changes[key]=fields[key];
    }
    if(!Object.keys(changes).length){setEdit(null);return;}
    const saved=await perform<CapabilityOutput<'k5_calendar_update_event'>>('event-update',
      {eventId:original.id,version:original.version,scope:draft.scope,
        ...(draft.scope!=='series'?{occurrenceStart:original.occurrenceStart||original.startsAt||original.startDate}:{}),changes});
    if(saved){setEdit(null);setNotice(saved.operation.status==='succeeded'?'Evento atualizado no Google.':'A Justisia está verificando o resultado no Google.');}
  }
  async function cancel() {
    if(!edit?.event)return;
    const {event,draft}=edit;
    const saved=await perform<CapabilityOutput<'k5_calendar_cancel_event'>>('event-cancel',
      {eventId:event.id,version:event.version,scope:draft.scope,
        ...(draft.scope!=='series'?{occurrenceStart:event.occurrenceStart||event.startsAt||event.startDate}: {})});
    if(saved){setEdit(null);setNotice(saved.operation.status==='succeeded'?'Evento cancelado no Google.':'A Justisia está verificando o cancelamento no Google.');}
  }
  async function respond(event:Event,response:'accepted'|'declined'|'tentative') {
    const saved=await perform<CapabilityOutput<'k5_calendar_respond'>>('event-respond',
      {eventId:event.id,occurrenceStart:event.occurrenceStart??undefined,response});
    if(saved)setNotice(saved.operation.status==='succeeded'?'Resposta registrada no Google.':'A Justisia está verificando a resposta no Google.');
  }
  function openShare(event:Event) {
    setSharing(event);setShareFields({title:event.title,notes:'',location:event.location});
  }
  async function saveShare(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(!sharing)return;
    const saved=await perform<CapabilityOutput<'k5_calendar_share_event'>>('event-share',
      {eventId:sharing.id,occurrenceStart:sharing.occurrenceStart??undefined,...shareFields});
    if(saved){setSharing(null);setNotice('Cópia revisada visível ao escritório.');}
  }
  async function unshare(shareId:string) {
    const saved=await perform<CapabilityOutput<'k5_calendar_unshare_event'>>('event-unshare',{shareId});
    if(saved)setNotice('Compartilhamento removido.');
  }
  async function discard(event:Event) {
    const saved=await perform<CapabilityOutput<'k5_calendar_discard_pending'>>('event-discard',{eventId:event.id});
    if(saved)setNotice('Pendência local descartada. Atualize para buscar o estado do Google.');
  }
  if(!status&&loading)return <p role="status" className="py-3 text-[13.5px] text-muted-foreground">Carregando Agenda Google…</p>;
  if(!status)return <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-[13.5px] text-destructive">{failure||'Não foi possível carregar a Agenda Google.'}</p>
    <Button variant="outline" onClick={()=>window.location.reload()}>Tentar novamente</Button></div>;
  const chosen=calendars.filter(c=>c.selected).length;
  const changed=selection.length!==chosen||selection.some(id=>!calendars.some(c=>c.id===id&&c.selected));
  // A re-read keeps the rows on screen; only a first load with nothing to show says so.
  const shown=section==='shared'?shared.length:events.length;
  return <div className="flex min-w-0 flex-col gap-5 max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <ChoiceGroup label="Agendas pessoais" value={section} onChange={setSection} options={[{value:'mine',label:'Minha agenda'},{value:'shared',label:'Compartilhados com o escritório'}]}/>
      <div className="flex flex-wrap items-center gap-2">
        {section==='mine'&&enabled&&calendars.some(c=>c.selected&&!c.readOnly)&&<Button variant="outline" className="[&_svg]:size-3.5" disabled={busy} onClick={startNew}><PlusIcon aria-hidden="true"/>Novo evento</Button>}
        {(section==='shared'||enabled)&&<Hint label="Atualizar"><Button variant="ghost" size="icon-sm" aria-label="Atualizar" className="text-muted-foreground" disabled={busy} onClick={()=>void update()}>
          <ArrowsClockwiseIcon aria-hidden="true" className={cn('size-3.5',busy&&'animate-spin motion-reduce:animate-none')}/></Button></Hint>}
      </div>
    </div>
    {failure&&<p role="alert" className="text-[13.5px] text-destructive">{failure}</p>}
    {notice&&<p role="status" className="text-[13px] text-muted-foreground">{notice}</p>}
    {section==='mine'&&enabled&&(calendars.length===0
      ?<p className="text-[13.5px] text-muted-foreground">Nenhum calendário ainda. Use Atualizar para buscar no Google.</p>
      // With nothing chosen the list is open, since nothing syncs until a calendar is saved; afterwards it folds away.
      :<details open={chosen===0} className="group">
        <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm text-[13.5px] outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9 [&::-webkit-details-marker]:hidden">
          <CaretDownIcon aria-hidden="true" className="size-3.5 -rotate-90 text-muted-foreground transition-transform duration-150 ease-(--ease) group-open:rotate-0"/>
          {chosen===0?'Escolha os calendários para sincronizar':`Calendários sincronizados · ${chosen}`}
        </summary>
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex flex-col">{calendars.map(calendar=><label key={calendar.id} className="flex min-h-11 items-center gap-3 text-[13.5px] md:min-h-9">
            <input type="checkbox" checked={selection.includes(calendar.id)} onChange={e=>{edited.current=true;const checked=e.target.checked;setSelection(current=>checked?[...current,calendar.id]:current.filter(id=>id!==calendar.id));}}
              className="size-4 accent-primary"/><span className="min-w-0 flex-1 truncate">{calendar.summary}</span>
            {(calendar.readOnly||calendar.syncState==='error')&&<span className={cn('text-xs',calendar.syncState==='error'?'text-destructive':'text-muted-foreground')}>{calendar.syncState==='error'?'Erro de sincronização':'Somente leitura'}</span>}
          </label>)}</div>
          <Button variant={changed?'default':'outline'} className="self-start" disabled={busy||!changed} onClick={()=>void select()}>Salvar seleção</Button>
        </div>
      </details>)}
    {section==='mine'&&!enabled?<GoogleConnectionNotice status={status} module="calendar"/>
      :section==='mine'&&chosen===0?null
      :loading&&!shown?<p role="status" className="py-3 text-[13.5px] text-muted-foreground">Carregando eventos…</p>
      :section==='shared'
        ?shared.length===0?<p className="py-3 text-[13.5px] text-muted-foreground">Nenhum evento foi compartilhado com o escritório neste dia.</p>
          :<div className="flex flex-col gap-0.5">{shared.map(item=><article key={item.id} className={row}>
            <UsersIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground"/>
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{item.title}</p><p className="text-[12.5px] text-muted-foreground">{item.ownerName}{item.location?` · ${item.location}`:''}</p>
              {item.notes&&<p className="mt-1 whitespace-pre-wrap text-[13.5px]">{item.notes}</p>}</div>
            {item.mine&&<Button variant="ghost" className={quiet} disabled={busy} onClick={()=>void unshare(item.id)}>Remover compartilhamento</Button>}
          </article>)}</div>
        :events.length===0?<p className="py-3 text-[13.5px] text-muted-foreground">Nenhum evento pessoal para este dia.</p>
          :<div className="flex flex-col gap-0.5">{events.map(event=><article key={event.id} className={row}>
            <CalendarBlankIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground"/>
            <div className="min-w-0 flex-1"><button type="button" onClick={()=>setEdit({event,draft:fromEvent(event)})}
              className="rounded-sm text-left text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{event.title||'Sem título'}</button>
              <p className="text-[12.5px] text-muted-foreground">{detail(event)} · {event.calendarName}{event.location?` · ${event.location}`:''}</p>
              {event.syncState!=='synced'&&<p className="text-[12.5px] text-destructive">{syncLabels[event.syncState]}{event.syncError?` · ${event.syncError}`:''}</p>}
              {event.meetingUrl&&<a href={event.meetingUrl} target="_blank" rel="noopener noreferrer" className="text-[12.5px] text-brand-ink underline-offset-4 hover:underline">Abrir reunião</a>}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1">
              {event.selfResponse&&<select aria-label={`Responder a ${event.title}`} value={event.selfResponse}
                onChange={e=>void respond(event,e.target.value as 'accepted'|'declined'|'tentative')} disabled={busy} className={`${selectStyle} w-auto md:h-[30px] md:text-[13px]`}>
                <option value="needsAction">Responder</option><option value="accepted">Aceitar</option><option value="tentative">Talvez</option><option value="declined">Recusar</option>
              </select>}
              {<Button variant="ghost" className={quiet} disabled={busy} onClick={()=>openShare(event)}>{event.shareId?'Revisar cópia':'Compartilhar'}</Button>}
              {event.shareId&&<Button variant="ghost" className={quiet} disabled={busy} onClick={()=>void unshare(event.shareId!)}>Deixar de compartilhar</Button>}
              {['remote_deleted','permission_lost','conflict','failed'].includes(event.syncState)&&
                <Button variant="ghost" className={quiet} disabled={busy} onClick={()=>void discard(event)}>Descartar pendência</Button>}
            </div>
          </article>)}</div>}
    {edit&&<Dialog open onOpenChange={open=>{if(!open&&!busy)setEdit(null);}}><DialogContent className="sm:max-w-[600px]">
      <DialogHeader><DialogTitle>{edit.event?'Evento pessoal':'Novo evento pessoal'}</DialogTitle>
        <DialogDescription>{edit.event?.readOnly?'Este calendário permite somente leitura.':'As alterações serão feitas na sua conta Google.'}</DialogDescription></DialogHeader>
      <form onSubmit={event=>void save(event)} className="grid gap-4">
        {!edit.event&&<label className="grid gap-1.5"><span className={fieldLabel}>Calendário</span><select value={edit.draft.calendarId} onChange={e=>changeDraft('calendarId',e.target.value)} className={selectStyle}>
          {calendars.filter(c=>c.selected&&!c.readOnly).map(c=><option key={c.id} value={c.id}>{c.summary}</option>)}</select></label>}
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-event-title">Título</Label><Input id="google-event-title" required maxLength={500} value={edit.draft.title}
          onChange={e=>changeDraft('title',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-event-description">Descrição</Label><Textarea id="google-event-description" value={edit.draft.description}
          onChange={e=>changeDraft('description',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-event-location">Local</Label><Input id="google-event-location" value={edit.draft.location}
          onChange={e=>changeDraft('location',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
        <label className="flex min-h-11 items-center gap-2.5 text-[13.5px] md:min-h-8"><input type="checkbox" className="size-4 accent-primary" checked={edit.draft.allDay}
          onChange={e=>changeDraft('allDay',e.target.checked)} disabled={Boolean(edit.event?.readOnly)}/>Dia inteiro</label>
        <div className="grid gap-3 sm:grid-cols-2">{edit.draft.allDay
          ?<><div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-start-date">Dia inicial</Label><Input id="google-start-date" type="date" required value={edit.draft.startDate}
            onChange={e=>changeDraft('startDate',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
            <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-end-date">Dia final exclusivo</Label><Input id="google-end-date" type="date" required value={edit.draft.endDate}
              onChange={e=>changeDraft('endDate',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div></>
          :<><div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-start-time">Início</Label><Input id="google-start-time" type="datetime-local" required value={edit.draft.startsAt}
            onChange={e=>changeDraft('startsAt',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
            <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-end-time">Fim</Label><Input id="google-end-time" type="datetime-local" required value={edit.draft.endsAt}
              onChange={e=>changeDraft('endsAt',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div></>}</div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-time-zone">Fuso horário IANA</Label><Input id="google-time-zone" required value={edit.draft.timeZone}
          onChange={e=>changeDraft('timeZone',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-recurrence">Repetição (uma regra por linha)</Label><Textarea id="google-recurrence" placeholder="RRULE:FREQ=WEEKLY;BYDAY=MO"
          value={edit.draft.recurrence} onChange={e=>changeDraft('recurrence',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="google-attendees">Convidados (e-mails separados por vírgula)</Label><Input id="google-attendees" value={edit.draft.attendees}
          onChange={e=>changeDraft('attendees',e.target.value)} readOnly={Boolean(edit.event?.readOnly)}/></div>
        {!edit.event&&<label className="flex min-h-11 items-center gap-2.5 text-[13.5px] md:min-h-8"><input type="checkbox" className="size-4 accent-primary" checked={edit.draft.addMeet}
          onChange={e=>changeDraft('addMeet',e.target.checked)}/>Criar link do Google Meet</label>}
        {edit.event?.recurring&&<label className="grid gap-1.5"><span className={fieldLabel}>Aplicar a</span><select className={selectStyle} value={edit.draft.scope}
          onChange={e=>changeDraft('scope',e.target.value as Scope)} disabled={edit.event.readOnly}>
          <option value="occurrence">Só esta ocorrência</option><option value="following">Esta e as próximas</option><option value="series">Série inteira</option>
        </select></label>}
        {edit.event?.htmlLink&&<Link href={edit.event.htmlLink} target="_blank" rel="noopener noreferrer" className="self-start text-[13.5px] text-brand-ink underline-offset-4 hover:underline">Abrir no Google Calendar</Link>}
        <DialogFooter><Button type="button" variant="outline" onClick={()=>setEdit(null)}>Fechar</Button>
          {edit.event&&!edit.event.readOnly&&<Button type="button" variant="ghost" disabled={busy} onClick={()=>void cancel()}>Cancelar evento</Button>}
          {!edit.event?.readOnly&&<Button type="submit" disabled={busy}>{busy?'Salvando…':edit.event?'Salvar alterações':'Criar evento'}</Button>}
        </DialogFooter>
      </form>
    </DialogContent></Dialog>}
    {sharing&&<Dialog open onOpenChange={open=>{if(!open&&!busy)setSharing(null);}}><DialogContent>
      <DialogHeader><DialogTitle>Compartilhar com o escritório</DialogTitle><DialogDescription>Revise só o que os colegas poderão ver. O evento Google continua privado.</DialogDescription></DialogHeader>
      <form onSubmit={event=>void saveShare(event)} className="grid gap-4">
        <p className="text-[13.5px] text-muted-foreground">Horário visível ao escritório: {detail(sharing)}</p>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="shared-title">Título visível</Label><Input id="shared-title" required maxLength={180} value={shareFields.title}
          onChange={e=>setShareFields(current=>({...current,title:e.target.value}))}/></div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="shared-notes">Observações visíveis</Label><Textarea id="shared-notes" value={shareFields.notes}
          onChange={e=>setShareFields(current=>({...current,notes:e.target.value}))}/></div>
        <div className="grid gap-1.5"><Label className={fieldLabel} htmlFor="shared-location">Local visível</Label><Input id="shared-location" value={shareFields.location}
          onChange={e=>setShareFields(current=>({...current,location:e.target.value}))}/></div>
        <DialogFooter><Button type="button" variant="outline" onClick={()=>setSharing(null)}>Cancelar</Button>
          <Button type="submit" disabled={busy}>Compartilhar cópia</Button></DialogFooter>
      </form>
    </DialogContent></Dialog>}
    {approvalDialog}
  </div>;
}
