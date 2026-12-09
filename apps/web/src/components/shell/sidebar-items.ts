import { BookOpenTextIcon, BriefcaseIcon, CalendarDotsIcon, ChatsIcon, FoldersIcon, WalletIcon } from '@/components/ui/icons';
import { appNavigation, navIsBeta, navIsReleased, type NavSlug } from '@/lib/navigation';
import { currentHref } from '@/lib/office-routes';
import { placeOf, type PlaceIcon } from './places';

/**
 * The sidebar's model on a computer: the places it links to, the modules under "Experimental" and
 * the recent conversations. Kept free of React so the rules can be tested on their own.
 */
export type SidebarLink = { id: 'drive' | 'agenda' | 'messages' | 'office' | 'finance' | 'playbooks'; label: string; href: string; icon: PlaceIcon; sections: readonly string[] };

/** Início, where the logo leads and "Novo pedido" starts: the greeting and a fresh composer. */
export const HOME_HREF = '/app/command-center';

/** The Cofre (id `drive`) also holds the cases, files and documents opened from it; Mensagens also holds E-mails and WhatsApp. */
export const sidebarLinks: readonly SidebarLink[] = [
  { id: 'drive', label: 'Cofre', href: '/app/vault', icon: FoldersIcon, sections: ['drive', 'vault', 'documents'] },
  { id: 'agenda', label: 'Agenda', href: '/app/calendar', icon: CalendarDotsIcon, sections: ['calendar'] },
  { id: 'messages', label: 'Mensagens', href: '/app/messages', icon: ChatsIcon, sections: ['messages', 'email', 'whatsapp'] },
  { id: 'office', label: 'Escritório', href: '/app/office', icon: BriefcaseIcon, sections: ['office'] },
  { id: 'finance', label: 'Financeiro', href: '/app/finance', icon: WalletIcon, sections: ['finance'] },
  { id: 'playbooks', label: 'Playbooks', href: '/app/playbooks', icon: BookOpenTextIcon, sections: ['playbooks'] },
];

/** The first segment after `/app/`, with the old Escritório and Honorários addresses moved to their new module. */
export function sectionOf(href: string): string {
  return new URL(currentHref(href), 'http://lume.invalid').pathname.split('/')[2] ?? '';
}

/** The sidebar link for the place on screen, if one holds it. */
export function activeSidebarLink(href: string): SidebarLink['id'] | null {
  const section = sectionOf(href);
  return sidebarLinks.find((link) => link.sections.includes(section))?.id ?? null;
}

/** Whether two addresses belong to the same module: the same sidebar link, or the same section outside it. */
export function sameModule(a: string, b: string): boolean {
  const link = activeSidebarLink(a);
  return link ? link === activeSidebarLink(b) : sectionOf(a) === sectionOf(b);
}

export type ExperimentalAccess = { whatsappEnabled: boolean; adsEnabled: boolean; locked: readonly string[] };
export type ExperimentalModule = { slug: NavSlug; href: string; label: string; icon: PlaceIcon; locked: boolean };

/**
 * The modules still in test (BETA) or sold apart from the plan, in the navigation's order. A module
 * not released stays out, and so do WhatsApp and Anúncios where the office does not have them. A
 * module the office has not opened stays in the list, marked locked: its page offers it.
 */
export function experimentalModules({ whatsappEnabled, adsEnabled, locked }: ExperimentalAccess): ExperimentalModule[] {
  return appNavigation
    .filter((item) => (navIsBeta(item) || ('extra' in item && item.extra)) && navIsReleased(item)
      && (item.slug !== 'whatsapp' || whatsappEnabled) && (item.slug !== 'ads' || adsEnabled))
    .map((item) => {
      const href = `/app/${item.slug}`;
      const place = placeOf(href);
      return { slug: item.slug, href, label: place.title, icon: place.icon, locked: locked.includes(item.slug) };
    });
}

/** How many conversations "Recentes" lists before "Ver todas". */
export const RECENT_CONVERSATIONS = 8;

/** The newest conversations first, as many as the sidebar shows. */
export function recentConversations<T extends { updatedAt: string }>(conversations: readonly T[], max = RECENT_CONVERSATIONS): T[] {
  return [...conversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, max);
}
