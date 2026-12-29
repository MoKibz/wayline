import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { DEFAULT_SETTINGS } from '@/domain/constants';
import type {
  AppSettings,
  JourneyHistoryEntry,
  JourneySession,
  Location,
  SavedPlace,
} from '@/domain/types';

const LS_KEYS = {
  SETTINGS: 'wayline:settings:v1',
  SAVED_PLACES: 'wayline:saved-places:v1',
  RECENT_LOCATIONS: 'wayline:recent-locations:v1',
  REWARD_ZONES: 'wayline:reward-zones:v1',
  COLOR_SCHEME: 'color-scheme',
} as const;

const IDB_KEYS = {
  HISTORY: 'wayline:journey-history:v1',
  ACTIVE_SESSION: 'wayline:active-session:v1',
} as const;

const memoryFallback = new Map<string, unknown>();

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function applyColorSchemeToDocument(theme: AppSettings['theme']): void {
  if (!isBrowser()) return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  const metaValue = theme === 'system' ? 'light dark' : theme;
  if (meta) {
    meta.setAttribute('content', metaValue);
  }
  try {
    if (theme === 'system') {
      localStorage.removeItem(LS_KEYS.COLOR_SCHEME);
    } else {
      localStorage.setItem(LS_KEYS.COLOR_SCHEME, theme);
    }
  } catch {
    // Ignore storage quota / private browsing errors
  }
}

export function loadSettings(): AppSettings {
  if (!isBrowser()) return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(LS_KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (!isBrowser()) return;
  applyColorSchemeToDocument(settings.theme);
  try {
    localStorage.setItem(LS_KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedPlaces(): SavedPlace[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(LS_KEYS.SAVED_PLACES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPlace[]) : [];
  } catch {
    return [];
  }
}

export function persistSavedPlaces(places: SavedPlace[]): void {
  if (!isBrowser()) return;
  try {
    localStorage.setItem(LS_KEYS.SAVED_PLACES, JSON.stringify(places));
  } catch {
    // Ignore
  }
}

export function loadRecentLocations(): Location[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(LS_KEYS.RECENT_LOCATIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Location[]) : [];
  } catch {
    return [];
  }
}

export function persistRecentLocations(locations: Location[]): void {
  if (!isBrowser()) return;
  try {
    // Never persist raw GPS coordinate crumbs in recent locations (Section 45 privacy)
    const filtered = locations.filter((l) => l.type !== 'gps').slice(0, 8);
    localStorage.setItem(LS_KEYS.RECENT_LOCATIONS, JSON.stringify(filtered));
  } catch {
    // Ignore
  }
}

export function loadRewardUnlockedZones(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(LS_KEYS.REWARD_ZONES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function persistRewardUnlockedZones(zoneIds: string[]): void {
  if (!isBrowser()) return;
  try {
    localStorage.setItem(LS_KEYS.REWARD_ZONES, JSON.stringify([...new Set(zoneIds)]));
  } catch {
    // Ignore
  }
}

export function clearRewardUnlockedZones(): void {
  if (!isBrowser()) return;
  try {
    localStorage.removeItem(LS_KEYS.REWARD_ZONES);
  } catch {
    // Ignore
  }
}

async function safeIdbGet<T>(key: string): Promise<T | undefined> {
  if (!isBrowser()) return undefined;
  try {
    if (typeof indexedDB === 'undefined') {
      return memoryFallback.get(key) as T | undefined;
    }
    return await idbGet<T>(key);
  } catch {
    return memoryFallback.get(key) as T | undefined;
  }
}

async function safeIdbSet<T>(key: string, value: T): Promise<void> {
  if (!isBrowser()) return;
  memoryFallback.set(key, value);
  try {
    if (typeof indexedDB !== 'undefined') {
      await idbSet(key, value);
    }
  } catch {
    // Memory fallback already updated
  }
}

async function safeIdbDel(key: string): Promise<void> {
  if (!isBrowser()) return;
  memoryFallback.delete(key);
  try {
    if (typeof indexedDB !== 'undefined') {
      await idbDel(key);
    }
  } catch {
    // Ignore
  }
}

export async function loadJourneyHistory(): Promise<JourneyHistoryEntry[]> {
  const entries = await safeIdbGet<JourneyHistoryEntry[]>(IDB_KEYS.HISTORY);
  return Array.isArray(entries) ? entries : [];
}

export async function persistJourneyHistory(entries: JourneyHistoryEntry[]): Promise<void> {
  await safeIdbSet(IDB_KEYS.HISTORY, entries.slice(0, 30));
}

export async function clearPersistedHistory(): Promise<void> {
  await safeIdbDel(IDB_KEYS.HISTORY);
}

export async function loadOfflineSession(): Promise<JourneySession | null> {
  const session = await safeIdbGet<JourneySession>(IDB_KEYS.ACTIVE_SESSION);
  return session ?? null;
}

export async function persistOfflineSession(session: JourneySession | null): Promise<void> {
  if (!session) {
    await safeIdbDel(IDB_KEYS.ACTIVE_SESSION);
    return;
  }
  // Strip any high-precision transient GPS coordinates before persisting (Section 45)
  const sanitized: JourneySession = {
    ...session,
    progress: {
      ...session.progress,
      lastKnownGps: undefined,
    },
  };
  await safeIdbSet(IDB_KEYS.ACTIVE_SESSION, sanitized);
}
