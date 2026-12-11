export const appNavigation = [
  { slug: "command-center", label: "Início", short: "Início" },
  { slug: "agents", label: "Justisia", short: "Justisia" },
  // The module is the Cofre: its screen, cases and files live under /app/vault. `drive` stays its id
  // (and /app/drive an old address of it).
  { slug: "drive", label: "Cofre", short: "Cofre" },
  { slug: "vault", label: "Cofre", short: "Cofre" },
  { slug: "research", label: "Pesquisa", short: "Pesquisa", beta: true, extra: true },
  { slug: "publications", label: "Processos", short: "Processos", beta: true, extra: true },
  { slug: "petition-models", label: "Modelos de petição", short: "Modelos", beta: true, extra: true },
  { slug: "dataset-review", label: "Revisão de exemplos", short: "Revisão", beta: true, extra: true },
  { slug: "calendar", label: "Agenda", short: "Agenda" },
  { slug: "office", label: "Escritório", short: "Escritório" },
  { slug: "finance", label: "Financeiro", short: "Financeiro" },
  { slug: "playbooks", label: "Playbooks", short: "Playbooks" },
  { slug: "calc", label: "Cálculos jurídicos", short: "Calc", beta: true, extra: true },
  { slug: "email", label: "E-mails", short: "E-mails" },
  { slug: "messages", label: "Mensagens", short: "Mensagens" },
  { slug: "whatsapp", label: "WhatsApp", short: "WhatsApp" },
  { slug: "ads", label: "Anúncios", short: "Anúncios", beta: true, extra: true },
  { slug: "integrations", label: "Integrações", short: "Integrações" },
  { slug: "billing", label: "Plano", short: "Plano" },
] as const;

export type NavSlug = (typeof appNavigation)[number]["slug"];

/** Where a module's link goes. The Cofre's screen is /app/vault under the module id `drive`; /app/drive only redirects old links. */
export function moduleHref(slug: NavSlug): string {
  return slug === "drive" ? "/app/vault" : `/app/${slug}`;
}

export function navIsBeta(item: (typeof appNavigation)[number]): boolean {
  return "beta" in item && item.beta;
}

/**
 * Extra modules are sold apart from the plan: an office opens one only during a month it bought, or
 * one a platform administrator granted. Every other module comes with the plan.
 */
type ExtraItem = Extract<(typeof appNavigation)[number], { extra: true }>;
export type ExtraModule = ExtraItem["slug"];
export const extraModuleSlugs: readonly ExtraModule[] = appNavigation.filter((item): item is ExtraItem => "extra" in item && item.extra).map(item => item.slug);

export function isExtraModule(slug: string): slug is ExtraModule {
  return (extraModuleSlugs as readonly string[]).includes(slug);
}

/**
 * Modules that were once sold apart and no longer exist as such. Their old checkouts and access
 * periods keep their name in Plano and in the administration.
 */
export const historicalModuleLabels: Record<string, string> = { honorarios: 'Honorários' };

/** Modules still being developed: their code stays, but the interface does not offer or open them. */
export const unreleasedModules: ReadonlySet<NavSlug> = new Set<NavSlug>(["research"]);

export function navIsReleased(item: (typeof appNavigation)[number]): boolean {
  return !unreleasedModules.has(item.slug);
}

/** Tabs inside the Agenda module. */
export const calendarSections = [{ slug: 'calendar', label: 'Compromissos' }, { slug: 'tasks', label: 'Tarefas' }] as const;

/** Tabs inside the Escritório module; the invitations received sit inside Associados. */
export const officeSections = [{ slug: 'clients', label: 'Clientes' }, { slug: 'associates', label: 'Associados' }, { slug: 'brand', label: 'Marca' }, { slug: 'activity', label: 'Atividade' }] as const;

/** Tabs inside the Financeiro module. */
export const financeSections = [{ slug: 'overview', label: 'Visão geral' }, { slug: 'entries', label: 'Lançamentos' }, { slug: 'honorarios', label: 'Honorários' }, { slug: 'reports', label: 'Relatórios' }] as const;

/** Shown only to platform administrators in the person's menu. */
export const adminNavigation = { href: "/app/admin", label: "Administração", short: "Admin" } as const;

/** The person's own page, reached from the workspace account menu. */
export const profileNavigation = { href: "/app/profile", label: "Perfil" } as const;
/** The pages of Perfil → Lume: how the Lume works for the person, and what it remembers about them. */
export const lumeProfilePages = {
  settings: { href: "/app/profile/justisia", label: "Personalizar Justisia" },
  memory: { href: "/app/profile/memory", label: "Memória da Justisia" },
} as const;
export const tutorialNavigation = { href: '/app/tutorial', label: 'Tutorial' } as const;

/** Tabs inside the Administração module. */
export const adminSections = [
  { slug: "", label: "Início" },
  { slug: "clients", label: "Clientes" },
  { slug: "finance", label: "Receita" },
  { slug: "usage", label: "Uso e Justisia" },
  { slug: "feedback", label: "Suporte" },
  { slug: "settings", label: "Configurações" },
] as const;
