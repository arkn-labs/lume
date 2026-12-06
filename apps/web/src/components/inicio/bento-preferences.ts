export const BENTO_STORAGE_KEY = 'k5.inicio.bento.v1';

export const BENTO_CARD_IDS = [
  'working',
  'needs',
  'activity',
  'cases',
  'agenda',
  'recents',
  'alerts',
] as const;

export type BentoCardId = (typeof BENTO_CARD_IDS)[number];

export type BentoPreferences = Record<BentoCardId, boolean>;

export type BentoCardMeta = {
  id: BentoCardId;
  label: string;
  description: string;
  defaultVisible: boolean;
};

export const BENTO_CARDS: readonly BentoCardMeta[] = [
  {
    id: 'working',
    label: 'Em andamento',
    description: 'Status ao vivo e conversas recentes com a Justisia.',
    defaultVisible: true,
  },
  {
    id: 'needs',
    label: 'Precisa de você',
    description: 'Confirmações pendentes, prazos e tarefas imediatas.',
    defaultVisible: true,
  },
  {
    id: 'activity',
    label: 'Atividade da semana',
    description: 'Prazos e movimentações distribuídos nos 7 dias da semana.',
    defaultVisible: true,
  },
  {
    id: 'cases',
    label: 'Casos ativos',
    description: 'Casos do escritório atualizados recentemente.',
    defaultVisible: true,
  },
  {
    id: 'agenda',
    label: 'Agenda e clientes',
    description: 'Compromissos de hoje, portal de clientes e atalhos rápidos.',
    defaultVisible: true,
  },
  {
    id: 'recents',
    label: 'Acessos recentes',
    description: 'Últimas conversas e abas abertas no espaço de trabalho.',
    defaultVisible: true,
  },
  {
    id: 'alerts',
    label: 'Alertas e publicações',
    description: 'Prazos vencidos e publicações judiciais de hoje.',
    defaultVisible: true,
  },
] as const;

export const DEFAULT_BENTO_PREFERENCES: BentoPreferences = Object.freeze({
  working: true,
  needs: true,
  activity: true,
  cases: true,
  agenda: true,
  recents: true,
  alerts: true,
});

export function parseBentoPreferences(raw: string | null | undefined): BentoPreferences {
  if (!raw) return { ...DEFAULT_BENTO_PREFERENCES };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_BENTO_PREFERENCES };
    }
    const record = parsed as Record<string, unknown>;
    const next = { ...DEFAULT_BENTO_PREFERENCES };
    for (const id of BENTO_CARD_IDS) {
      if (typeof record[id] === 'boolean') {
        next[id] = record[id];
      }
    }
    return next;
  } catch {
    return { ...DEFAULT_BENTO_PREFERENCES };
  }
}

export function serializeBentoPreferences(prefs: BentoPreferences): string {
  const normalized: Record<BentoCardId, boolean> = { ...DEFAULT_BENTO_PREFERENCES };
  for (const id of BENTO_CARD_IDS) {
    normalized[id] = Boolean(prefs[id]);
  }
  return JSON.stringify(normalized);
}

export function isDefaultBentoPreferences(prefs: BentoPreferences): boolean {
  return BENTO_CARD_IDS.every((id) => prefs[id] === DEFAULT_BENTO_PREFERENCES[id]);
}

export function visibleBentoCount(prefs: BentoPreferences): number {
  return BENTO_CARD_IDS.reduce((count, id) => count + (prefs[id] ? 1 : 0), 0);
}

function defaultStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSnapshot: BentoPreferences = DEFAULT_BENTO_PREFERENCES;

function emit() {
  for (const listener of listeners) listener();
}

export function readBentoPreferences(storage?: Pick<Storage, 'getItem'> | null): BentoPreferences {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return { ...DEFAULT_BENTO_PREFERENCES };
  try {
    return parseBentoPreferences(store.getItem(BENTO_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_BENTO_PREFERENCES };
  }
}

/**
 * Referentially stable snapshot for React's `useSyncExternalStore`.
 * Keeps the same object reference while the stored value is unchanged.
 */
export function readBentoPreferencesSnapshot(): BentoPreferences {
  const store = defaultStorage();
  if (!store) return DEFAULT_BENTO_PREFERENCES;
  try {
    const raw = store.getItem(BENTO_STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    cachedSnapshot = raw ? parseBentoPreferences(raw) : DEFAULT_BENTO_PREFERENCES;
    return cachedSnapshot;
  } catch {
    return DEFAULT_BENTO_PREFERENCES;
  }
}

export function serverBentoPreferencesSnapshot(): BentoPreferences {
  return DEFAULT_BENTO_PREFERENCES;
}

export function writeBentoPreferences(
  next: BentoPreferences,
  storage?: Pick<Storage, 'setItem'> | null,
): BentoPreferences {
  const normalized = parseBentoPreferences(serializeBentoPreferences(next));
  const raw = serializeBentoPreferences(normalized);
  const store = storage === undefined ? defaultStorage() : storage;
  if (store) {
    try {
      store.setItem(BENTO_STORAGE_KEY, raw);
    } catch {
      // Private browsing or quota errors keep preferences in memory for the current session.
    }
  }
  cachedRaw = raw;
  cachedSnapshot = normalized;
  emit();
  return normalized;
}

export function toggleBentoCard(
  id: BentoCardId,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): BentoPreferences {
  const current = storage === undefined ? readBentoPreferencesSnapshot() : readBentoPreferences(storage);
  return writeBentoPreferences({ ...current, [id]: !current[id] }, storage);
}

export function resetBentoPreferences(
  storage?: Pick<Storage, 'removeItem'> | null,
): BentoPreferences {
  const store = storage === undefined ? defaultStorage() : storage;
  if (store) {
    try {
      store.removeItem(BENTO_STORAGE_KEY);
    } catch {
      // Ignore storage errors and still reset in-memory state.
    }
  }
  cachedRaw = null;
  cachedSnapshot = DEFAULT_BENTO_PREFERENCES;
  emit();
  return DEFAULT_BENTO_PREFERENCES;
}

export function subscribeBentoPreferences(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === BENTO_STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}
