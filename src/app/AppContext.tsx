import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivityItem,
  AirQualitySnapshot,
  ConsolidationProposal,
  EligibleIndoorRecommendation,
  GeoLocation,
  HouseholdProfile,
  ImpactLedgerReport,
  ProposalConfirmationState,
  RoutineDecisionTrace,
  SavedPlanRecord,
  UserDecisionState,
  WorkspaceStateV1,
} from '../../shared/schemas/domain';
import { DEMO_SCENARIOS, getDemoScenarioById } from '../data/fixtures/shantiDemo';
import type { LowerPollutionWindow } from '../domain/exposure/exposureProxy';
import { getEnvironmentalContext, unavailableForecast } from '../domain/exposure/environment';
import { coordinateKey } from '../../shared/forecastTime';
import { WorkspaceStateV1Schema } from '../../shared/schemas/domain';
import { PLAN_METHODOLOGY } from '../domain/plan/revision';
import { createLatestRequestGate } from '../services/api/latestRequest';
import { canApplyReview, type ConstraintReview } from '../domain/household/constraintReview';
import { buildEffectivePlan, type EffectivePlan } from '../domain/plan/effectivePlan';
import { selectIndoorRecommendations } from '../domain/recommendations/indoorShield';
import { buildImpactLedger } from '../domain/impact/impactLedger';
import { fetchAirQualityApi } from '../services/api/client';
import { getApproximateBrowserLocation } from '../services/browserLocation';
import {
  clearAllLocalWorkspaceData,
  createDefaultWorkspaceState,
  createPersonalHousehold,
  loadCachedAirQualitySnapshot,
  loadWorkspaceState,
  saveCachedAirQualitySnapshot,
  saveWorkspaceState,
} from '../storage/workspaceStorage';
import { TRANSLATIONS, type AppLanguage, type TranslationBundle } from '../i18n/translations';

export type AppViewId =
  | 'dashboard'
  | 'household'
  | 'routine'
  | 'community'
  | 'indoor'
  | 'impact'
  | 'assistant'
  | 'about';

type ForecastRequest =
  | { status: 'idle' }
  | { status: 'locating' | 'loading' | 'updated' | 'location-error' | 'forecast-error'; message: string };

export interface AppContextValue {
  activeView: AppViewId;
  setActiveView: (view: AppViewId) => void;
  workspace: WorkspaceStateV1;
  t: TranslationBundle;
  setLanguage: (lang: AppLanguage) => void;
  activeHousehold: HouseholdProfile;
  setActiveHouseholdId: (id: string) => void;
  airQuality: AirQualitySnapshot;
  forecastRequest: ForecastRequest;
  environment: ReturnType<typeof getEnvironmentalContext>;
  workspaceError: string | null;
  corruptionNotice: string | null;
  dismissCorruptionNotice: () => void;
  lowerPollutionWindows: LowerPollutionWindow[];
  activeRoutineTraces: RoutineDecisionTrace[];
  allRoutineTraces: RoutineDecisionTrace[];
  communityProposals: ConsolidationProposal[];
  indoorRecommendations: EligibleIndoorRecommendation[];
  impactLedger: ImpactLedgerReport;
  effectivePlan: EffectivePlan;
  // Actions
  completeOnboarding: (loadDemo?: boolean) => void;
  loadDemoScenario: (scenarioId?: string) => void;
  selectLiveLocation: (selection: GeoLocation | 'device') => Promise<void>;
  cancelForecastRequest: () => void;
  useSyntheticForecast: () => void;
  updateHousehold: (updated: HouseholdProfile) => boolean;
  addHousehold: () => boolean;
  deleteHousehold: (id: string) => boolean;
  addHouseholdActivity: (householdId: string, activity: ActivityItem) => boolean;
  updateHouseholdActivity: (householdId: string, activity: ActivityItem) => boolean;
  deleteHouseholdActivity: (householdId: string, activityId: string) => void;
  applyConstraintReview: (review: ConstraintReview, allowSensitive: boolean) => boolean;
  setRoutineDecision: (activityId: string, decision: UserDecisionState) => void;
  setProposalConfirmation: (proposalId: string, state: ProposalConfirmationState) => void;
  saveCurrentPlanSnapshot: (name: string) => boolean;
  loadSavedPlanSnapshot: (planId: string) => void;
  deleteSavedPlanSnapshot: (planId: string) => void;
  importWorkspaceState: (next: WorkspaceStateV1) => boolean;
  resetAllLocalData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const VALID_VIEWS: readonly AppViewId[] = [
  'dashboard',
  'household',
  'routine',
  'community',
  'indoor',
  'impact',
  'assistant',
  'about',
];

function getInitialViewFromLocation(): AppViewId {
  if (typeof window === 'undefined') return 'dashboard';
  const seg = window.location.pathname.replace(/^\/+/, '').split('/')[0] as AppViewId;
  return VALID_VIEWS.includes(seg) ? seg : 'dashboard';
}

function shouldAutostartFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

function forecastForWorkspace(workspace: WorkspaceStateV1): AirQualitySnapshot {
  const selection = workspace.forecastSelection;
  if (selection?.kind === 'live') return loadCachedAirQualitySnapshot(selection.location) ?? unavailableForecast(selection.location);
  if (selection?.kind === 'personal') return unavailableForecast({
    id: 'unselected', name: 'Select your location', country: 'India', latitude: 0, longitude: 0, timezone: 'Asia/Kolkata',
  });
  return getDemoScenarioById(selection?.scenarioId ?? workspace.activeScenarioId).forecast;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoad = useMemo(() => loadWorkspaceState(), []);
  const autostart = useMemo(() => shouldAutostartFromUrl(), []);

  const [workspace, setWorkspaceState] = useState<WorkspaceStateV1>(() => ({
    ...initialLoad.state,
    onboardingCompleted: initialLoad.state.onboardingCompleted || autostart,
  }));
  const workspaceRef = useRef(workspace);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const setWorkspace = useCallback((change: WorkspaceStateV1 | ((current: WorkspaceStateV1) => WorkspaceStateV1)): boolean => {
    const candidate = typeof change === 'function' ? change(workspaceRef.current) : change;
    const checked = WorkspaceStateV1Schema.safeParse(candidate);
    if (!checked.success) {
      setWorkspaceError(checked.error.issues[0]?.message ?? 'Invalid workspace change.');
      return false;
    }
    // The validator checks invariants while the immutable update preserves unchanged references.
    workspaceRef.current = candidate;
    setWorkspaceState(candidate);
    setWorkspaceError(null);
    return true;
  }, []);
  const [corruptionNotice, setCorruptionNotice] = useState<string | null>(
    initialLoad.recoveredFromCorruption
      ? 'Previous saved browser data could not be validated and was safely reset to the default demonstration workspace.'
      : null,
  );
  const [activeView, setActiveViewState] = useState<AppViewId>(getInitialViewFromLocation);

  const [snapshot, setAirQuality] = useState(() => forecastForWorkspace(initialLoad.state));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const environmentClock = snapshot.dataState === 'demo' ? 0 : now;
  const environment = useMemo(() => getEnvironmentalContext(snapshot, environmentClock), [snapshot, environmentClock]);
  const airQuality = useMemo(() => environment.stale ? {
    ...snapshot, dataState: 'cached' as const, isStale: true,
    notice: 'Stored forecast expired. Refresh this location before using it to plan.',
  } : snapshot, [environment.stale, snapshot]);
  const [forecastRequest, setForecastRequest] = useState<ForecastRequest>({ status: 'idle' });
  const forecastGate = useMemo(createLatestRequestGate, []);

  const cancelForecastRequest = useCallback(() => {
    forecastGate.cancel();
    setForecastRequest({ status: 'idle' });
  }, [forecastGate]);

  useEffect(() => {
    if (activeView !== 'dashboard' && (forecastRequest.status === 'locating' || forecastRequest.status === 'location-error')) {
      cancelForecastRequest();
    }
  }, [activeView, forecastRequest.status, cancelForecastRequest]);

  const setActiveView = useCallback((view: AppViewId) => {
    setActiveViewState(view);
    if (typeof window !== 'undefined') {
      const targetPath = view === 'dashboard' ? '/' : `/${view}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ view }, '', targetPath);
        window.requestAnimationFrame(() => document.getElementById('main-content')?.focus());
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setActiveViewState(getInitialViewFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Persist workspace state whenever it changes
  useEffect(() => {
    if (!saveWorkspaceState(workspace)) setWorkspaceError('Changes are held in this tab. Browser storage is unavailable or full. Export your workspace before leaving.');
  }, [workspace]);

  useEffect(() => { document.documentElement.lang = workspace.language; }, [workspace.language]);

  const activeHousehold = useMemo(() => {
    return (
      workspace.households.find((h) => h.id === workspace.activeHouseholdId) ??
      workspace.households[0]
    );
  }, [workspace.households, workspace.activeHouseholdId]);

  const lowerPollutionWindows = environment.windows;
  const effectivePlan = useMemo(() => buildEffectivePlan(
    workspace.households, environment.planning, workspace.routineDecisions, workspace.proposalConfirmations,
    JSON.stringify([coordinateKey(airQuality.location), environment.planningDate]), environment.minimumStart,
  ), [workspace.households, workspace.routineDecisions, workspace.proposalConfirmations, airQuality.location, environment]);
  const allRoutineTraces = effectivePlan.routineTraces;
  const activeRoutineTraces = useMemo(
    () => allRoutineTraces.filter((trace) => trace.householdId === activeHousehold.id),
    [allRoutineTraces, activeHousehold.id],
  );

  const currentPm25 = environment.current?.pm25 ?? null;
  const indoorRecommendations = useMemo(
    () => selectIndoorRecommendations(activeHousehold, currentPm25, { forecastWindows: environment.windows }),
    [activeHousehold, currentPm25, environment.windows],
  );

  const impactLedger = useMemo(() => buildImpactLedger(effectivePlan), [effectivePlan]);

  const setLanguage = useCallback((language: AppLanguage) => {
    setWorkspace((prev) => ({ ...prev, language, updatedAt: new Date().toISOString() }));
  }, []);

  const setActiveHouseholdId = useCallback((id: string) => {
    setWorkspace((prev) => ({ ...prev, activeHouseholdId: id }));
  }, []);

  const switchForecast = useCallback((next: AirQualitySnapshot) => {
    cancelForecastRequest();
    setAirQuality(next);
    setNow(Date.now());
  }, [cancelForecastRequest]);

  const loadDemoScenario = useCallback((scenarioId?: string) => {
    const preset = getDemoScenarioById(scenarioId ?? DEMO_SCENARIOS[0].id);
    if (setWorkspace((prev) => ({
      ...prev, onboardingCompleted: true, activeScenarioId: preset.id,
      forecastSelection: { kind: 'demo', scenarioId: preset.id },
      activeHouseholdId: preset.households[0].id, households: structuredClone(preset.households),
      routineDecisions: {}, proposalConfirmations: {}, updatedAt: new Date().toISOString(),
    }))) switchForecast(preset.forecast);
  }, [setWorkspace, switchForecast]);

  const completeOnboarding = useCallback((loadDemo = true) => {
    if (loadDemo) return loadDemoScenario();
    const household = createPersonalHousehold(crypto.randomUUID());
    const selection = { kind: 'personal' } as const;
    if (setWorkspace((prev) => ({
      ...prev, onboardingCompleted: true, activeHouseholdId: household.id, households: [household],
      forecastSelection: selection, routineDecisions: {}, proposalConfirmations: {}, updatedAt: new Date().toISOString(),
    }))) switchForecast(forecastForWorkspace(workspaceRef.current));
  }, [loadDemoScenario, setWorkspace, switchForecast]);

  const selectLiveLocation = useCallback(async (selection: GeoLocation | 'device') => {
    const request = forecastGate.begin();
    const fromDevice = selection === 'device';
    let location: GeoLocation;
    if (fromDevice) {
      setForecastRequest({
        status: 'locating',
        message: 'Finding your approximate location. Allow access if your browser asks.',
      });
      try {
        location = await getApproximateBrowserLocation(request.signal);
      } catch (err) {
        if (forecastGate.isCurrent(request)) {
          const message = err instanceof Error ? err.message : 'Your browser could not get your location.';
          setForecastRequest({ status: 'location-error', message });
        }
        return;
      }
      if (!forecastGate.isCurrent(request)) return;
    } else {
      location = selection;
    }
    const resolveTimeZone = location.id.startsWith('geo-');
    const fallback = loadCachedAirQualitySnapshot(location);
    setWorkspace((prev) => ({
      ...prev, forecastSelection: { kind: 'live', location },
      households: prev.households.map((household) => ({ ...household, city: location.name.slice(0, 80) })),
      updatedAt: new Date().toISOString(),
    }));
    setAirQuality(fallback ?? unavailableForecast(location));
    setForecastRequest({
      status: 'loading',
      message: fromDevice ? 'Approximate location found. Loading AirPulse forecast…' : 'Loading AirPulse forecast…',
    });
    try {
      const result = await fetchAirQualityApi(location, request.signal, resolveTimeZone);
      if (!forecastGate.isCurrent(request)) return;
      const expected = resolveTimeZone ? { ...location, timezone: result.location.timezone } : location;
      if (coordinateKey(result.location) !== coordinateKey(expected)) throw new Error('AirPulse returned a forecast for a different location. Retry or select a city.');
      const forecast = { ...result, location: expected };
      if (expected.timezone !== location.timezone) {
        setWorkspace((prev) => ({ ...prev, forecastSelection: { kind: 'live', location: expected } }));
      }
      setAirQuality(forecast);
      setNow(Date.now());
      if (result.isStale) {
        setForecastRequest({
          status: 'forecast-error',
          message: 'Open-Meteo did not provide a fresh forecast. Showing stale cached data. Try again shortly.',
        });
      } else {
        const message = result.dataState === 'live' ? 'AirPulse live forecast updated.' : 'AirPulse loaded a recent cached forecast.';
        setForecastRequest({ status: 'updated', message });
      }
      saveCachedAirQualitySnapshot(forecast);
    } catch (err) {
      if (!forecastGate.isCurrent(request)) return;
      const message = err instanceof Error ? err.message : 'Unable to load the forecast.';
      setForecastRequest({
        status: 'forecast-error',
        message: fromDevice ? `Approximate location found, but the forecast could not load. ${message}` : message,
      });
      setAirQuality(fallback ?? unavailableForecast(location));
    }
  }, [forecastGate, setWorkspace]);

  const useSyntheticForecast = useCallback(() => {
    const preset = getDemoScenarioById(workspace.activeScenarioId);
    if (setWorkspace((prev) => ({ ...prev, forecastSelection: { kind: 'demo', scenarioId: preset.id } }))) {
      switchForecast(preset.forecast);
    }
  }, [setWorkspace, switchForecast, workspace.activeScenarioId]);

  const updateHousehold = useCallback((updated: HouseholdProfile) => setWorkspace((prev) => ({
    ...prev, households: prev.households.map((household) => household.id === updated.id ? updated : household),
    updatedAt: new Date().toISOString(),
  })), [setWorkspace]);

  const addHousehold = useCallback(() => setWorkspace((prev) => {
    const household = createPersonalHousehold(crypto.randomUUID(), `Household ${prev.households.length + 1}`);
    household.city = prev.households[0].city;
    return { ...prev, households: [...prev.households, household], activeHouseholdId: household.id, updatedAt: new Date().toISOString() };
  }), [setWorkspace]);

  const deleteHousehold = useCallback((id: string) => setWorkspace((prev) => {
    const households = prev.households.filter((household) => household.id !== id);
    return { ...prev, households, activeHouseholdId: prev.activeHouseholdId === id ? households[0]?.id ?? '' : prev.activeHouseholdId,
      updatedAt: new Date().toISOString() };
  }), [setWorkspace]);

  const addHouseholdActivity = useCallback((householdId: string, activity: ActivityItem) => setWorkspace((prev) => ({
    ...prev, households: prev.households.map((household) => household.id === householdId
      ? { ...household, activities: [...household.activities, activity] } : household),
    updatedAt: new Date().toISOString(),
  })), [setWorkspace]);

  const updateHouseholdActivity = useCallback((householdId: string, activity: ActivityItem) => {
    return setWorkspace((prev) => ({
      ...prev,
      households: prev.households.map((hh) =>
        hh.id === householdId
          ? {
              ...hh,
              activities: hh.activities.map((a) => (a.id === activity.id ? activity : a)),
            }
          : hh,
      ),
      updatedAt: new Date().toISOString(),
    }));
  }, [setWorkspace]);

  const deleteHouseholdActivity = useCallback((householdId: string, activityId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      households: prev.households.map((hh) =>
        hh.id === householdId
          ? { ...hh, activities: hh.activities.filter((a) => a.id !== activityId) }
          : hh,
      ),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const applyConstraintReview = useCallback((review: ConstraintReview, allowSensitive: boolean) => {
    const current = workspaceRef.current;
    const household = current.households.find((entry) => entry.id === current.activeHouseholdId);
    if (!review.updated || !canApplyReview(household, review, allowSensitive)) {
      setWorkspaceError('This review is out of date or needs explicit approval. Run extraction again for the selected household.');
      return false;
    }
    return updateHousehold(review.updated);
  }, [updateHousehold]);

  const canConfirmForecast = useCallback(() => {
    const current = getEnvironmentalContext(snapshot);
    if (current.stale || current.planningDate !== environment.planningDate) {
      setNow(Date.now());
      return false;
    }
    return true;
  }, [environment.planningDate, snapshot]);

  const setRoutineDecision = useCallback((revision: string, decision: UserDecisionState) => {
    if (decision === 'accepted' && !canConfirmForecast()) return;
    if (!effectivePlan.routineTraces.some((trace) => trace.revision === revision && !trace.confirmationBlocked)) return;
    setWorkspace((prev) => ({
      ...prev,
      routineDecisions: {
        ...prev.routineDecisions,
        [revision]: decision,
      },
      updatedAt: new Date().toISOString(),
    }));
  }, [canConfirmForecast, effectivePlan.routineTraces, setWorkspace]);

  const setProposalConfirmation = useCallback(
    (revision: string, state: ProposalConfirmationState) => {
      if (state === 'confirmed_locally' && !canConfirmForecast()) return;
      if (!effectivePlan.proposals.some((proposal) => proposal.revision === revision && proposal.status === 'accepted_eligible')) return;
      setWorkspace((prev) => ({
        ...prev,
        proposalConfirmations: {
          ...prev.proposalConfirmations,
          [revision]: state,
        },
        updatedAt: new Date().toISOString(),
      }));
    },
    [canConfirmForecast, effectivePlan.proposals, setWorkspace],
  );

  const saveCurrentPlanSnapshot = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 80);
    if (!trimmed) return false;
    return setWorkspace((prev) => {
      const record: SavedPlanRecord = {
        id: crypto.randomUUID(),
        name: trimmed,
        createdAt: new Date().toISOString(),
        scenarioLabel: airQuality.location.name.slice(0, 100),
        activeHouseholdId: prev.activeHouseholdId, forecastSelection: prev.forecastSelection,
        forecast: snapshot, methodology: PLAN_METHODOLOGY, plannedAt: environmentClock, forecastRevision: effectivePlan.forecastRevision,
        city: prev.households[0]?.city ?? 'New Delhi',
        households: structuredClone(prev.households),
        routineDecisions: { ...prev.routineDecisions },
        proposalConfirmations: { ...prev.proposalConfirmations },
      };
      return {
        ...prev,
        savedPlans: [record, ...prev.savedPlans].slice(0, 12),
        updatedAt: new Date().toISOString(),
      };
    });
  }, [airQuality.location.name, effectivePlan.forecastRevision, environmentClock, setWorkspace, snapshot]);

  const loadSavedPlanSnapshot = useCallback((planId: string) => {
    const found = workspaceRef.current.savedPlans.find((plan) => plan.id === planId);
    if (!found) return;
    const restored = setWorkspace((prev) => ({
      ...prev, activeHouseholdId: found.activeHouseholdId ?? found.households[0].id,
      households: structuredClone(found.households), forecastSelection: found.forecastSelection,
      routineDecisions: { ...found.routineDecisions }, proposalConfirmations: { ...found.proposalConfirmations },
      updatedAt: new Date().toISOString(),
    }));
    if (restored) {
      const archive = found.forecast;
      switchForecast(archive ? { ...archive, dataState: archive.dataState === 'live' ? 'cached' : archive.dataState } :
        forecastForWorkspace(workspaceRef.current));
    }
  }, [setWorkspace, switchForecast]);

  const deleteSavedPlanSnapshot = useCallback((planId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      savedPlans: prev.savedPlans.filter((p) => p.id !== planId),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const importWorkspaceState = useCallback((next: WorkspaceStateV1) => {
    const saved = setWorkspace({ ...next, onboardingCompleted: true, updatedAt: new Date().toISOString() });
    if (saved) switchForecast(forecastForWorkspace(next));
    return saved;
  }, [setWorkspace, switchForecast]);

  const resetAllLocalData = useCallback(() => {
    forecastGate.cancel();
    clearAllLocalWorkspaceData();
    const fresh = createDefaultWorkspaceState();
    if (setWorkspace(fresh)) switchForecast(forecastForWorkspace(fresh));
  }, [forecastGate, setWorkspace, switchForecast]);

  const value: AppContextValue = {
    activeView,
    setActiveView,
    workspace,
    t: TRANSLATIONS[workspace.language],
    setLanguage,
    activeHousehold,
    setActiveHouseholdId,
    airQuality,
    forecastRequest,
    environment,
    workspaceError,
    corruptionNotice,
    dismissCorruptionNotice: () => setCorruptionNotice(null),
    lowerPollutionWindows,
    activeRoutineTraces,
    allRoutineTraces,
    communityProposals: effectivePlan.proposals,
    effectivePlan,
    indoorRecommendations,
    impactLedger,
    completeOnboarding,
    loadDemoScenario,
    selectLiveLocation,
    cancelForecastRequest,
    useSyntheticForecast,
    updateHousehold,
    addHousehold,
    deleteHousehold,
    addHouseholdActivity,
    updateHouseholdActivity,
    deleteHouseholdActivity,
    applyConstraintReview,
    setRoutineDecision,
    setProposalConfirmation,
    saveCurrentPlanSnapshot,
    loadSavedPlanSnapshot,
    deleteSavedPlanSnapshot,
    importWorkspaceState,
    resetAllLocalData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
