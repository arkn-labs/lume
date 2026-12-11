import { BookOpenTextIcon, ImageIcon, BooksIcon, BriefcaseIcon, CalculatorIcon, CalendarBlankIcon, CalendarDotsIcon, ChatCircleIcon, ChatIcon, CheckSquareIcon, ClipboardTextIcon, CreditCardIcon, EnvelopeIcon, EnvelopeOpenIcon, FileIcon, FileTextIcon, FolderIcon, FoldersIcon, HouseIcon, MegaphoneIcon, PlugIcon, PulseIcon, QuestionIcon, ScalesIcon, ShieldIcon, StackIcon, UserCircleIcon, UserPlusIcon, UsersIcon, WalletIcon, type AppIcon } from '@/components/ui/icons';
import { adminNavigation, appNavigation, calendarSections, financeSections, officeSections, profileNavigation, tutorialNavigation } from '@/lib/navigation';
import { calendarViewOf, currentHref, financeViewOf, officeViewOf } from '@/lib/office-routes';
import type { CanvasSubject } from './shell-context';

export type PlaceIcon = AppIcon;

/** Where a route sits in the canvas: the tab it opens in, its default name and icon, and its subject. */
export type CanvasPlace = { tab: string; title: string; icon: PlaceIcon; subject: CanvasSubject };

export const HOME_HREF = '/app/command-center';

const label = (slug: string) => appNavigation.find((item) => item.slug === slug)?.label ?? 'Página';

const sections: Record<string, { title: string; icon: PlaceIcon }> = {
  drive: { title: label('drive'), icon: FoldersIcon },
  vault: { title: 'Casos', icon: StackIcon },
  research: { title: label('research'), icon: ScalesIcon },
  publications: { title: label('publications'), icon: EnvelopeOpenIcon },
  'petition-models': { title: label('petition-models'), icon: FileTextIcon },
  'dataset-review': { title: label('dataset-review'), icon: ClipboardTextIcon },
  calc: { title: 'Cálculos', icon: CalculatorIcon },
  email: { title: label('email'), icon: EnvelopeIcon },
  messages: { title: label('messages'), icon: ChatIcon },
  whatsapp: { title: label('whatsapp'), icon: ChatCircleIcon },
  ads: { title: label('ads'), icon: MegaphoneIcon },
  playbooks: { title: label('playbooks'), icon: BookOpenTextIcon },
  integrations: { title: label('integrations'), icon: PlugIcon },
  billing: { title: label('billing'), icon: CreditCardIcon },
  profile: { title: profileNavigation.label, icon: UserCircleIcon },
  tutorial: { title: tutorialNavigation.label, icon: QuestionIcon },
  admin: { title: adminNavigation.label, icon: ShieldIcon },
};

/** The module's own name and icon are its place until the address names a view; they are also the module's tab and its entry in search. */
const modules = {
  calendar: { title: label('calendar'), icon: CalendarDotsIcon },
  office: { title: label('office'), icon: BriefcaseIcon },
  finance: { title: label('finance'), icon: WalletIcon },
};

const viewIcons: Record<(typeof calendarSections)[number]['slug'] | (typeof officeSections)[number]['slug'], PlaceIcon> = {
  calendar: CalendarBlankIcon, tasks: CheckSquareIcon, clients: UsersIcon, associates: UserPlusIcon, brand: ImageIcon, activity: PulseIcon,
};

/** Calendário holds Agenda and Tarefas (and one task); Escritório holds Clientes, Associados and Atividade (and one client). */
function officePlace(section: 'calendar' | 'office', rest: string[], search: URLSearchParams): Omit<CanvasPlace, 'tab' | 'subject'> {
  if (section === 'office' && rest[0] === 'clients' && rest[1]) return { title: 'Cliente', icon: UsersIcon };
  if (section === 'calendar' && rest[0] === 'tasks' && rest[1]) return { title: 'Tarefa', icon: CheckSquareIcon };
  const view = search.get('view');
  if (!view) return modules[section];
  const chosen = section === 'calendar' ? calendarSections.find((item) => item.slug === calendarViewOf(view)) : officeSections.find((item) => item.slug === officeViewOf(view));
  return chosen ? { title: chosen.label, icon: viewIcons[chosen.slug] } : modules[section];
}

/** Financeiro holds its four views, Propostas and Contas e categorias, all in the one `finance` tab. */
function financePlace(rest: string[], search: URLSearchParams): Omit<CanvasPlace, 'tab' | 'subject'> {
  if (rest[0] === 'propostas') return { title: 'Propostas', icon: FileTextIcon };
  if (rest[0] === 'contas') return { title: 'Contas e categorias', icon: WalletIcon };
  const view = search.get('view');
  if (!view) return modules.finance;
  const chosen = financeSections.find((item) => item.slug === financeViewOf(view));
  return chosen && chosen.slug !== 'overview' ? { title: chosen.label, icon: WalletIcon } : modules.finance;
}

const modulePlace = (tab: string, title: string, icon: PlaceIcon): CanvasPlace => ({ tab, title, icon, subject: { kind: 'module', slug: tab, title } });

/**
 * The canvas opens one tab per case, document and module. Moving inside one of them (a view of
 * Calendário or Escritório, a section of Administração) stays in its tab.
 */
export function placeOf(href: string): CanvasPlace {
  const url = new URL(currentHref(href), 'http://lume.invalid');
  const [section = '', ...rest] = url.pathname.replace(/^\/app\/?/, '').split('/').filter(Boolean);
  if (!section || section === 'command-center') return { tab: 'inicio', title: 'Início', icon: HouseIcon, subject: { kind: 'office' } };
  if (section === 'vault' && rest[0] === 'cases' && rest[1]) {
    return { tab: `case:${rest[1]}`, title: 'Caso', icon: FolderIcon, subject: { kind: 'case', caseId: rest[1], title: 'Caso' } };
  }
  if (section === 'vault' && rest[0] === 'library') return modulePlace('vault:library', 'Biblioteca', BooksIcon);
  // /app/vault is the Vault's screen, the module whose id stays `drive`.
  if ((section === 'vault' && !rest[0]) || section === 'drive') return modulePlace('drive', sections.drive.title, sections.drive.icon);
  if (section === 'documents' && rest[0]) {
    return { tab: `document:${rest[0]}`, title: 'Documento', icon: FileTextIcon, subject: { kind: 'document', documentId: rest[0], title: 'Documento' } };
  }
  if (section === 'calendar' || section === 'office') {
    const place = officePlace(section, rest, url.searchParams);
    return modulePlace(section, place.title, place.icon);
  }
  if (section === 'finance') {
    const place = financePlace(rest, url.searchParams);
    return modulePlace('finance', place.title, place.icon);
  }
  const known = sections[section];
  return known ? modulePlace(section, known.title, known.icon) : modulePlace(section, 'Página', FileIcon);
}

/** The Lume's own route belongs to the panel: with the canvas shell it never opens a canvas tab. */
export function isPanelRoute(href: string) {
  return /^\/app\/agents(\/|$)/.test(pathnameOf(href));
}

/** The route without its query, for comparing what a view described with where a tab is now. */
export function pathnameOf(href: string) {
  return new URL(href, 'http://lume.invalid').pathname;
}
