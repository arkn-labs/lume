export const appNavigation = [
  { slug: "command-center", label: "Início", short: "Início" },
  { slug: "agents", label: "Lume", short: "Lume" },
  { slug: "vault", label: "Cofre", short: "Cofre" },
  { slug: "research", label: "Pesquisa", short: "Pesquisa", beta: true },
  { slug: "publications", label: "Processos", short: "Processos", beta: true },
  { slug: "petition-models", label: "Modelos de petição", short: "Modelos", beta: true },
  { slug: "dataset-review", label: "Revisão de exemplos", short: "Revisão", beta: true },
  { slug: "calendar", label: "Calendário", short: "Calendário" },
  { slug: "office", label: "Escritório", short: "Escritório" },
  { slug: "honorarios", label: "Honorários", short: "Honorários", beta: true },
  { slug: "calc", label: "Cálculos jurídicos", short: "Calc", beta: true },
  { slug: "email", label: "E-mails", short: "E-mails" },
  { slug: "messages", label: "Mensagens", short: "Mensagens" },
  { slug: "whatsapp", label: "WhatsApp", short: "WhatsApp" },
  { slug: "ads", label: "Anúncios", short: "Anúncios", beta: true },
  { slug: "integrations", label: "Integrações", short: "Integrações" },
  { slug: "billing", label: "Plano", short: "Plano" },
] as const;

export type NavSlug = (typeof appNavigation)[number]["slug"];

export function navIsBeta(item: (typeof appNavigation)[number]): boolean {
  return "beta" in item && item.beta;
}

/** Modules still being developed: their code stays, but the interface does not offer or open them. */
export const unreleasedModules: ReadonlySet<NavSlug> = new Set<NavSlug>(["research"]);

export function navIsReleased(item: (typeof appNavigation)[number]): boolean {
  return !unreleasedModules.has(item.slug);
}

/** Tabs inside the Calendário module. */
export const calendarSections = [{ slug: 'calendar', label: 'Agenda' }, { slug: 'tasks', label: 'Tarefas' }] as const;

/** Tabs inside the Escritório module; the invitations received sit inside Associados. */
export const officeSections = [{ slug: 'clients', label: 'Clientes' }, { slug: 'associates', label: 'Associados' }, { slug: 'activity', label: 'Atividade' }] as const;

/** Shown only to platform administrators in the workspace launcher. */
export const adminNavigation = { href: "/app/admin", label: "Administração", short: "Admin" } as const;

/** The person's own page, reached from the workspace account menu. */
export const profileNavigation = { href: "/app/profile", label: "Perfil" } as const;
/** The pages of Perfil → Lume: how the Lume works for the person, and what it remembers about them. */
export const lumeProfilePages = {
  settings: { href: "/app/profile/lume", label: "Personalizar Lume" },
  memory: { href: "/app/profile/memory", label: "Memória do Lume" },
} as const;
export const tutorialNavigation = { href: '/app/tutorial', label: 'Tutorial' } as const;

/** Tabs inside the Administração module. */
export const adminSections = [
  { slug: "feedback", label: "Feedback" },
  { slug: "clients", label: "Clientes" },
  { slug: "finance", label: "Financeiro" },
  { slug: "usage", label: "Uso" },
  { slug: "ai", label: "IA" },
  { slug: "credentials", label: "Credenciais" },
  { slug: "audit", label: "Auditoria" },
] as const;
