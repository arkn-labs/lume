/** Tabs inside the Agenda module. */
export const calendarSections = [{ slug: 'calendar', label: 'Compromissos' }, { slug: 'tasks', label: 'Tarefas' }] as const;

/** Tabs inside the Escritório module; the invitations received sit inside Associados. */
export const officeSections = [{ slug: 'clients', label: 'Clientes' }, { slug: 'associates', label: 'Associados' }, { slug: 'activity', label: 'Atividade' }] as const;

export const CALENDAR_PATH = '/app/calendar';
export const OFFICE_PATH = '/app/office';

export type CalendarView = (typeof calendarSections)[number]['slug'];
export type OfficeView = (typeof officeSections)[number]['slug'];

/** The view each module opens on when its address names none. */
export const defaultCalendarView: CalendarView = 'calendar';
export const defaultOfficeView: OfficeView = 'clients';

export const calendarViewOf = (value: string | null | undefined): CalendarView => calendarSections.find((section) => section.slug === value)?.slug ?? defaultCalendarView;
export const officeViewOf = (value: string | null | undefined): OfficeView => officeSections.find((section) => section.slug === value)?.slug ?? defaultOfficeView;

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

export const taskHref = (id: string, from?: 'kanban') => withQuery(`${CALENDAR_PATH}/tasks/${encodeURIComponent(id)}`, { from });
export const clientHref = (id: string) => `${OFFICE_PATH}/clients/${encodeURIComponent(id)}`;
/** A signature envelope of a client: its editor while a draft, then where it is followed. */
export const envelopeHref = (clientId: string, envelopeId: string) => `${clientHref(clientId)}/assinaturas/${encodeURIComponent(envelopeId)}`;
/** A new envelope for a client; `documento`, `nome` and `caso` start it on a Cofre PDF and its case, `sig` and `versao` on a saved Sig version. */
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

/** The address as the app has it now: an old Escritório address becomes its new one. */
export function currentHref(href: string): string {
  return legacyAgendaHref(href) ?? href;
}

/** A page's `searchParams` as the query of an address, repeated keys kept. */
export function queryOf(search: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, item);
  return query.size ? `?${query}` : '';
}
