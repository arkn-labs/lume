import { Activity, Briefcase, Calculator, Calendar, CalendarDays, CircleHelp, CircleUser, ClipboardCheck, CreditCard, File, FileText, Folder, House, Layers, Library, Mail, MailOpen, Megaphone, MessageCircle, MessageSquare, Plug, Scale, Shield, SquareCheck, UserPlus, Users, Wallet } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';
import { adminNavigation, appNavigation, calendarSections, officeSections, profileNavigation, tutorialNavigation } from '@/lib/navigation';
import { calendarViewOf, currentHref, officeViewOf } from '@/lib/office-routes';
import type { CanvasSubject } from './shell-context';

export type PlaceIcon = ComponentType<SVGProps<SVGSVGElement>>;

/** Where a route sits in the canvas: the tab it opens in, its default name and icon, and its subject. */
export type CanvasPlace = { tab: string; title: string; icon: PlaceIcon; subject: CanvasSubject };

export const HOME_HREF = '/app/command-center';

const label = (slug: string) => appNavigation.find((item) => item.slug === slug)?.label ?? 'Página';

const sections: Record<string, { title: string; icon: PlaceIcon }> = {
  vault: { title: 'Casos', icon: Layers },
  research: { title: label('research'), icon: Scale },
  publications: { title: label('publications'), icon: MailOpen },
  'petition-models': { title: label('petition-models'), icon: FileText },
  'dataset-review': { title: label('dataset-review'), icon: ClipboardCheck },
  honorarios: { title: label('honorarios'), icon: Wallet },
  calc: { title: 'Cálculos', icon: Calculator },
  email: { title: label('email'), icon: Mail },
  messages: { title: label('messages'), icon: MessageSquare },
  whatsapp: { title: label('whatsapp'), icon: MessageCircle },
  ads: { title: label('ads'), icon: Megaphone },
  integrations: { title: label('integrations'), icon: Plug },
  billing: { title: label('billing'), icon: CreditCard },
  profile: { title: profileNavigation.label, icon: CircleUser },
  tutorial: { title: tutorialNavigation.label, icon: CircleHelp },
  admin: { title: adminNavigation.label, icon: Shield },
};

/** The module's own name and icon are its place until the address names a view; they are also the module's tab and launcher entry. */
const modules = {
  calendar: { title: label('calendar'), icon: CalendarDays },
  office: { title: label('office'), icon: Briefcase },
};

const viewIcons: Record<(typeof calendarSections)[number]['slug'] | (typeof officeSections)[number]['slug'], PlaceIcon> = {
  calendar: Calendar, tasks: SquareCheck, clients: Users, associates: UserPlus, activity: Activity,
};

/** Calendário holds Agenda and Tarefas (and one task); Escritório holds Clientes, Associados and Atividade (and one client). */
function officePlace(section: 'calendar' | 'office', rest: string[], search: URLSearchParams): Omit<CanvasPlace, 'tab' | 'subject'> {
  if (section === 'office' && rest[0] === 'clients' && rest[1]) return { title: 'Cliente', icon: Users };
  if (section === 'calendar' && rest[0] === 'tasks' && rest[1]) return { title: 'Tarefa', icon: SquareCheck };
  const view = search.get('view');
  if (!view) return modules[section];
  const chosen = section === 'calendar' ? calendarSections.find((item) => item.slug === calendarViewOf(view)) : officeSections.find((item) => item.slug === officeViewOf(view));
  return chosen ? { title: chosen.label, icon: viewIcons[chosen.slug] } : modules[section];
}

const modulePlace = (tab: string, title: string, icon: PlaceIcon): CanvasPlace => ({ tab, title, icon, subject: { kind: 'module', slug: tab, title } });

/**
 * The canvas opens one tab per case, document and module. Moving inside one of them (a view of
 * Calendário or Escritório, a section of Administração) stays in its tab.
 */
export function placeOf(href: string): CanvasPlace {
  const url = new URL(currentHref(href), 'http://lume.invalid');
  const [section = '', ...rest] = url.pathname.replace(/^\/app\/?/, '').split('/').filter(Boolean);
  if (!section || section === 'command-center') return { tab: 'inicio', title: 'Início', icon: House, subject: { kind: 'office' } };
  if (section === 'vault' && rest[0] === 'cases' && rest[1]) {
    return { tab: `case:${rest[1]}`, title: 'Caso', icon: Folder, subject: { kind: 'case', caseId: rest[1], title: 'Caso' } };
  }
  if (section === 'vault' && rest[0] === 'library') return modulePlace('vault:library', 'Biblioteca', Library);
  if (section === 'documents' && rest[0]) {
    return { tab: `document:${rest[0]}`, title: 'Documento', icon: FileText, subject: { kind: 'document', documentId: rest[0], title: 'Documento' } };
  }
  if (section === 'calendar' || section === 'office') {
    const place = officePlace(section, rest, url.searchParams);
    return modulePlace(section, place.title, place.icon);
  }
  const known = sections[section];
  return known ? modulePlace(section, known.title, known.icon) : modulePlace(section, 'Página', File);
}

/** The Lume's own route belongs to the panel: with the canvas shell it never opens a canvas tab. */
export function isPanelRoute(href: string) {
  return /^\/app\/agents(\/|$)/.test(pathnameOf(href));
}

/** The route without its query, for comparing what a view described with where a tab is now. */
export function pathnameOf(href: string) {
  return new URL(href, 'http://lume.invalid').pathname;
}
