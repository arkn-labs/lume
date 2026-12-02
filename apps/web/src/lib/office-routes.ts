import { calendarSections, financeSections, officeSections } from './navigation';

export const CALENDAR_PATH = '/app/calendar';
export const OFFICE_PATH = '/app/office';
export const FINANCE_PATH = '/app/finance';

export type CalendarView = (typeof calendarSections)[number]['slug'];
export type OfficeView = (typeof officeSections)[number]['slug'];
export type FinanceView = (typeof financeSections)[number]['slug'];

/** The view each module opens on when its address names none. */
export const defaultCalendarView: CalendarView = 'calendar';
export const defaultOfficeView: OfficeView = 'clients';
export const defaultFinanceView: FinanceView = 'overview';

export const calendarViewOf = (value: string | null | undefined): CalendarView => calendarSections.find((section) => section.slug === value)?.slug ?? defaultCalendarView;
export const officeViewOf = (value: string | null | undefined): OfficeView => officeSections.find((section) => section.slug === value)?.slug ?? defaultOfficeView;
export const financeViewOf = (value: string | null | undefined): FinanceView => financeSections.find((section) => section.slug === value)?.slug ?? defaultFinanceView;

type Params = Record<string, string | null | undefined>;

function withQuery(path: string, params: Params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  return query.size ? `${path}?${query}` : path;
}

/** A view of Calendário. The default view has no `view` in its address, so one place has one address. */
export function calendarHref(view: CalendarView = defaultCalendarView, params: Params = {}) {
  return withQuery(CALENDAR_PATH, { ...(view === defaultCalendarView ? {} : { view }), ...params });
}

/** A view of Escritório, with the default view left out of the address like `calendarHref`. */
export function officeHref(view: OfficeView = defaultOfficeView, params: Params = {}) {
  return withQuery(OFFICE_PATH, { ...(view === defaultOfficeView ? {} : { view }), ...params });
}

/** A view of Financeiro, with the default view left out of the address like `calendarHref`. */
export function financeHref(view: FinanceView = defaultFinanceView, params: Params = {}) {
  return withQuery(FINANCE_PATH, { ...(view === defaultFinanceView ? {} : { view }), ...params });
}

export const taskHref = (id: string, from?: 'kanban') => withQuery(`${CALENDAR_PATH}/tasks/${encodeURIComponent(id)}`, { from });
export const clientHref = (id: string) => `${OFFICE_PATH}/clients/${encodeURIComponent(id)}`;
/** A signature envelope of a client: its editor while a draft, then where it is followed. */
export const envelopeHref = (clientId: string, envelopeId: string) => `${clientHref(clientId)}/assinaturas/${encodeURIComponent(envelopeId)}`;
/** A new envelope for a client; `documento`, `nome` and `caso` start it on a Cofre PDF and its case, `sig` and `versao` on a saved Justisia document version. */
export const newEnvelopeHref = (clientId: string, params: Params = {}) => withQuery(`${clientHref(clientId)}/assinaturas/nova`, params);

/**
 * Where an address of the old Escritório module (`/app/agenda…`) lives now, or null for any other
 * address. Hrefs saved in notifications, messages, emails and browser tabs still point at the old
 * module. Tarefas, Agenda and the activity of a record go to Calendário; Clientes, Associados and
 * Atividade to Escritório; the old Convites view is part of Associados. Its address without a view
 * opened Tarefas, and so it does here.
 */
export function legacyAgendaHref(href: string): string | null {
  const url = new URL(href, 'https://lume.invalid');
  const detail = /^\/app\/agenda\/(tasks|clients)\/([^/]+)\/?$/.exec(url.pathname);
  if (detail) return `${detail[1] === 'tasks' ? CALENDAR_PATH : OFFICE_PATH}/${detail[1]}/${detail[2]}${url.search}`;
  if (!/^\/app\/agenda\/?$/.test(url.pathname)) return null;
  const params = Object.fromEntries(url.searchParams);
  const { view, ...rest } = params;
  const people = view === 'invites' ? 'associates' : view;
  if (people === 'clients' || people === 'associates' || people === 'activity') return officeHref(people, rest);
  return calendarHref(view === 'calendar' ? 'calendar' : 'tasks', rest);
}

/** The query keys an old Honorários address carried that still mean something in Financeiro. */
const honorariosKeys = ['tab', 'clientId', 'caseId', 'agreementId', 'novo'] as const;

/**
 * Where an address of the old Honorários module (`/app/honorarios…`) lives now, or null for any
 * other address. Honorários is a view of Financeiro; its Propostas page moved with it.
 */
export function legacyHonorariosHref(href: string): string | null {
  const url = new URL(href, 'https://lume.invalid');
  if (/^\/app\/honorarios\/propostas\/?$/.test(url.pathname)) return `${FINANCE_PATH}/propostas${url.search}`;
  if (!/^\/app\/honorarios\/?$/.test(url.pathname)) return null;
  const params: Params = {};
  for (const key of honorariosKeys) params[key] = url.searchParams.get(key);
  return financeHref('honorarios', params);
}

/** The address as the app has it now: an old Escritório or Honorários address becomes its new one. */
export function currentHref(href: string): string {
  return legacyAgendaHref(href) ?? legacyHonorariosHref(href) ?? href;
}

/** A page's `searchParams` as the query of an address, repeated keys kept. */
export function queryOf(search: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  return query.size ? `?${query}` : '';
}
