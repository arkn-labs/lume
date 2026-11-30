import type { QueryKey } from '@tanstack/react-query';

/*
 * The parts of office data the browser caches, so a write refreshes only the reads it can change.
 * A read names the areas it shows; a write names the areas it changes. Either side may say `all`:
 * a read that gathers the whole office (Início, the activity feed, search, the case page) refreshes
 * after every write, and a write that can rename what other screens show (a case, a client, the
 * office itself) refreshes every read. Whatever this file does not know is `all` on both sides, so
 * a new screen or route is never left stale: it only refreshes more than it needs to.
 */
export type Area =
  | 'agenda' | 'cases' | 'clients' | 'honorarios' | 'finance' | 'judicial' | 'notifications' | 'documents'
  | 'calc' | 'research' | 'collaboration' | 'google' | 'messages' | 'conversations' | 'sessions' | 'settings';
export type Areas = readonly Area[] | 'all';

/** Whether a write to `changed` can change a read of `shown`. */
export function overlaps(shown: Areas, changed: Areas) {
  return shown === 'all' || changed === 'all' || shown.some(area => changed.includes(area));
}

// Writes ------------------------------------------------------------------------------------------

/** Capabilities that change more than their prefix says; checked before the prefixes below. */
const capabilityWrites: Record<string, Areas> = {
  k5_vault_create_case: 'all', k5_vault_update_case: 'all', k5_vault_delete_case: 'all',
  k5_session_end_global: 'all',
  k5_judicial_link_case: ['judicial', 'cases'], k5_judicial_unlink_case: ['judicial', 'cases'], k5_judicial_confirm_link: ['judicial', 'cases'],
  k5_gmail_import_attachment: ['google', 'documents'],
  k5_portal_publish_charge: ['collaboration', 'honorarios'], k5_portal_withdraw_charge: ['collaboration', 'honorarios'],
  k5_notifications_follow_case: ['notifications', 'cases'],
};

/** By the capability's module, the first word after `k5_`. Clients rename what other screens show. */
const moduleWrites: Record<string, Areas> = {
  agenda: ['agenda'], calendar: ['agenda', 'google'], case: ['agenda', 'documents'],
  crm: 'all',
  artifacts: ['documents'], docs: ['documents'], documents: ['documents'], docx: ['documents'], drive: ['documents', 'google'], knowledge: ['documents'], vault: ['documents'],
  runs: ['documents', 'research'], research: ['research'],
  // Honorários feed Financeiro's balances and reports, and a finance write can settle or bill a fee.
  honorarios: ['honorarios', 'finance'], finance: ['finance', 'honorarios'], asaas: ['honorarios', 'finance'],
  calc: ['calc'], judicial: ['judicial'], notifications: ['notifications'],
  collaboration: ['collaboration', 'documents'], portal: ['collaboration', 'documents'],
  gmail: ['google'], google: ['google'],
  messages: ['messages'], whatsapp: ['messages'], conversations: ['conversations'],
  agent: ['settings'], memory: ['settings'],
};

/** What a write capability (or a tool the Lume ran) changes. */
export function capabilityWriteAreas(name: string): Areas {
  if (name in capabilityWrites) return capabilityWrites[name];
  const prefix = /^k5_([a-z]+)_/.exec(name)?.[1];
  return prefix && prefix in moduleWrites ? moduleWrites[prefix] : 'all';
}

/** What a write to one of the app's routes changes, by its path; the first match wins. */
const routeWrites: Array<[RegExp, Areas]> = [
  // A case itself (create, rename, delete) is shown everywhere; what is filed under it is not.
  [/^\/api\/vault\/cases(\/[^/]+)?$/, 'all'],
  [/^\/api\/cases\/[^/]+\/pages(\/|$)/, ['documents']],
  [/^\/api\/(vault|artifacts|drive|citations|knowledge|petition-models|signatures|canvas)(\/|$)/, ['documents']],
  [/^\/api\/agenda(\/|$)/, ['agenda']],
  [/^\/api\/honorarios(\/|$)/, ['honorarios', 'finance']],
  [/^\/api\/finance(\/|$)/, ['finance', 'honorarios']],
  [/^\/api\/asaas(\/|$)/, ['honorarios', 'finance']],
  [/^\/api\/calc(\/|$)/, ['calc']],
  [/^\/api\/judicial(\/|$)/, ['judicial']],
  [/^\/api\/notifications(\/|$)/, ['notifications']],
  [/^\/api\/collaboration(\/|$)/, ['collaboration', 'documents']],
  [/^\/api\/research(\/|$)/, ['research']],
  [/^\/api\/runs(\/|$)/, ['documents', 'research']],
  [/^\/api\/integrations\/google(\/|$)/, ['google', 'documents']],
  [/^\/api\/(messages|whatsapp)(\/|$)/, ['messages']],
  [/^\/api\/conversations(\/|$)/, ['conversations']],
  [/^\/api\/session\/devices(\/|$)/, ['sessions']],
];

export function routeWriteAreas(pathname: string): Areas {
  return routeWrites.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'all';
}

// Reads -------------------------------------------------------------------------------------------

/** A capability read by its module; a client's page also shows its activities, fees and cases. */
const capabilityReads: Record<string, Areas> = {
  k5_crm_get_client: ['clients', 'agenda', 'honorarios', 'cases'],
  k5_vault_list_cases: ['cases'],
};
const moduleReads: Record<string, Areas> = {
  agenda: ['agenda'], crm: ['clients'], honorarios: ['honorarios'], finance: ['finance'], judicial: ['judicial'],
  notifications: ['notifications'], research: ['research'],
};

/** The second part of a key under `WORKSPACE_KEY` (or the third, for `route` reads). */
const namedReads: Record<string, Areas> = {
  'agenda-list': ['agenda', 'clients'], 'agenda-markers': ['agenda'],
  'calc-list': ['calc'], 'calc-drafts': ['calc'],
  'honorarios-list': ['honorarios'], honorario: ['honorarios'], 'fee-quotes': ['honorarios'],
  'judicial-inbox': ['judicial'], 'oab-state': ['judicial'],
  'drive-pages': ['documents'], drive: ['documents'], 'vault-documents': ['documents'], 'vault-document-options': ['documents'],
  'case-artifacts': ['documents'], 'case-pages': ['documents'], 'artifact-citations': ['documents'], 'inicio-artifacts': ['documents'],
  'petition-models': ['documents'],
  'vault-cases': ['cases'],
  collaboration: ['collaboration', 'documents', 'honorarios'],
  'google-status': ['google'], 'gmail-list': ['google'],
  sessions: ['sessions'],
};

/** What a cached read shows, from its key. */
export function readAreas(key: QueryKey): Areas {
  const [, kind, name] = key;
  if (kind === 'capability' && typeof name === 'string') {
    if (name in capabilityReads) return capabilityReads[name];
    const prefix = /^k5_([a-z]+)_/.exec(name)?.[1];
    return prefix && prefix in moduleReads ? moduleReads[prefix] : 'all';
  }
  const named = kind === 'route' ? name : kind;
  if (typeof named === 'string' && named in namedReads) return namedReads[named];
  // Every Financeiro read (`finance-overview`, `finance-entries`, …) shows finance data only.
  return typeof named === 'string' && named.startsWith('finance-') ? ['finance'] : 'all';
}
