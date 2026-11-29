import {
  AirQualitySnapshotSchema,
  WorkspaceStateV1Schema,
  type AirQualitySnapshot,
  type WorkspaceStateV1,
  type HouseholdProfile,
  type GeoLocation,
} from '../../shared/schemas/domain';
import { coordinateKey } from '../../shared/forecastTime';
import { FORECAST_FRESH_MS } from '../domain/exposure/environment';
import { DEMO_SCENARIOS } from '../data/fixtures/shantiDemo';

export const WORKSPACE_STORAGE_KEY = 'smogsync_workspace_v1';
export const AIR_QUALITY_CACHE_KEY = 'smogsync_air_quality_cache_v1';

export function createDefaultWorkspaceState(): WorkspaceStateV1 {
  const defaultScenario = DEMO_SCENARIOS[0];
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    language: 'en',
    onboardingCompleted: false,
    activeScenarioId: defaultScenario.id,
    forecastSelection: { kind: 'demo', scenarioId: defaultScenario.id },
    activeHouseholdId: defaultScenario.households[0].id,
    households: structuredClone(defaultScenario.households),
    routineDecisions: {},
    proposalConfirmations: {},
    savedPlans: [],
  };
}

export function createPersonalHousehold(id: string, label = 'My household'): HouseholdProfile {
  return {
    id, anonymousLabel: label, city: 'Choose a location', memberCount: 1, priorities: [], budgetCategory: 'zero_budget',
    equipment: {
      hasHepaPurifier: false, hasKitchenExhaust: false, hasCrossVentilation: false,
      hasN95Masks: false, hasDampMop: false, usesIncenseOrDhoop: false, cookingFuel: 'unspecified',
    },
    communityPrefs: {
      voluntaryParticipation: false, adultManagedConfirmed: false,
      maxAdditionalTimeMinutes: 0, maxAdditionalExposureUgH: 0, carryingCapacityUnits: 1,
    },
    activities: [],
  };
}

/**
 * Backward-compatible migration pipeline for persisted workspace data.
 * Recovers gracefully from corrupted or incompatible localStorage entries.
 */
export function migrateWorkspacePayload(raw: unknown): WorkspaceStateV1 | null {
  if (!raw || typeof raw !== 'object') return null;

  const candidate = raw as Record<string, unknown>;
  // Example v0 -> v1 forward migration support
  if (candidate.schemaVersion === undefined && Array.isArray(candidate.households)) {
    const upgraded = {
      ...createDefaultWorkspaceState(),
      ...candidate,
      schemaVersion: 1 as const,
      updatedAt: new Date().toISOString(),
    };
    const parsed = WorkspaceStateV1Schema.safeParse(upgraded);
    return parsed.success ? parsed.data : null;
  }

  const parsed = WorkspaceStateV1Schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function loadWorkspaceState(): { state: WorkspaceStateV1; recoveredFromCorruption: boolean } {
  if (typeof window === 'undefined') {
    return { state: createDefaultWorkspaceState(), recoveredFromCorruption: false };
  }

  try {
    const rawStr = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!rawStr) {
      return { state: createDefaultWorkspaceState(), recoveredFromCorruption: false };
    }
    const parsedJson: unknown = JSON.parse(rawStr);
    const migrated = migrateWorkspacePayload(parsedJson);
    if (!migrated) {
      return { state: createDefaultWorkspaceState(), recoveredFromCorruption: true };
    }
    return { state: migrated, recoveredFromCorruption: false };
  } catch {
    return { state: createDefaultWorkspaceState(), recoveredFromCorruption: true };
  }
}

export function saveWorkspaceState(state: WorkspaceStateV1): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const validated = WorkspaceStateV1Schema.safeParse(state);
    if (!validated.success) return false;
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(validated.data));
    return true;
  } catch {
    return false;
  }
}

export function clearAllLocalWorkspaceData(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    const forecastKeys = Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i));
    forecastKeys.filter((key) => key?.startsWith(AIR_QUALITY_CACHE_KEY)).forEach((key) => window.localStorage.removeItem(key!));
  } catch {
    // Browser storage can be disabled.
  }
  if (typeof caches !== 'undefined') void caches.delete('smogsync-airquality-api').catch(() => {});
}

export function saveCachedAirQualitySnapshot(snapshot: AirQualitySnapshot): void {
  if (typeof window === 'undefined') return;
  if (snapshot.dataState === 'demo' || snapshot.dataState === 'unavailable') return;
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i))
      .filter((key): key is string => Boolean(key?.startsWith(`${AIR_QUALITY_CACHE_KEY}:`)));
    const key = `${AIR_QUALITY_CACHE_KEY}:${coordinateKey(snapshot.location)}`;
    window.localStorage.removeItem(key);
    if (keys.length >= 8 && !keys.includes(key)) window.localStorage.removeItem(keys[0]);
    window.localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Loads locally cached environmental data for offline access.
 * ALWAYS marks dataState='cached' and never misrepresents cached data as live.
 */
export function loadCachedAirQualitySnapshot(location: GeoLocation): AirQualitySnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${AIR_QUALITY_CACHE_KEY}:${coordinateKey(location)}`);
    if (!raw) return null;
    const parsed = AirQualitySnapshotSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || coordinateKey(parsed.data.location) !== coordinateKey(location)) return null;
    const ageMs = Date.now() - Date.parse(parsed.data.retrievedAt);
    const isStale = parsed.data.isStale || !Number.isFinite(ageMs) || ageMs > FORECAST_FRESH_MS || ageMs < -60_000;
    return {
      ...parsed.data,
      location,
      dataState: 'cached',
      isStale,
      notice: `Offline/browser-cached forecast originally retrieved at ${parsed.data.retrievedAt}. This is NOT live environmental data.`,
    };
  } catch {
    return null;
  }
}
