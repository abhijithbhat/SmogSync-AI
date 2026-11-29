import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivityItem,
  AirQualitySnapshot,
  ConsolidationProposal,
  EligibleIndoorRecommendation,
  ExtractedConstraintPatch,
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
import { findLowerPollutionWindows, type LowerPollutionWindow } from '../domain/exposure/exposureProxy';
import { optimiseHouseholdRoutine } from '../domain/scheduling/routineShift';
import { generateCommunityProposals } from '../domain/matching/communitySync';
import { selectIndoorRecommendations } from '../domain/recommendations/indoorShield';
import { buildImpactLedger } from '../domain/impact/impactLedger';
import { fetchAirQualityApi } from '../services/api/client';
import {
  clearAllLocalWorkspaceData,
  createDefaultWorkspaceState,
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

export interface AppContextValue {
  activeView: AppViewId;
  setActiveView: (view: AppViewId) => void;
  workspace: WorkspaceStateV1;
  t: TranslationBundle;
  setLanguage: (lang: AppLanguage) => void;
  activeHousehold: HouseholdProfile;
  setActiveHouseholdId: (id: string) => void;
  airQuality: AirQualitySnapshot;
  airQualityLoading: boolean;
  airQualityError: string | null;
  corruptionNotice: string | null;
  dismissCorruptionNotice: () => void;
  lowerPollutionWindows: LowerPollutionWindow[];
  activeRoutineTraces: RoutineDecisionTrace[];
  allRoutineTraces: RoutineDecisionTrace[];
  communityProposals: ConsolidationProposal[];
  indoorRecommendations: EligibleIndoorRecommendation[];
  impactLedger: ImpactLedgerReport;
  // Actions
  completeOnboarding: (loadDemo?: boolean) => void;
  loadDemoScenario: (scenarioId?: string) => void;
  selectLiveLocation: (location: GeoLocation) => Promise<void>;
  useSyntheticForecast: () => void;
  updateHousehold: (updated: HouseholdProfile) => void;
  addHouseholdActivity: (householdId: string, activity: ActivityItem) => void;
  updateHouseholdActivity: (householdId: string, activity: ActivityItem) => void;
  deleteHouseholdActivity: (householdId: string, activityId: string) => void;
  applyExtractedConstraintPatch: (householdId: string, patch: ExtractedConstraintPatch) => void;
  setRoutineDecision: (activityId: string, decision: UserDecisionState) => void;
  setProposalConfirmation: (proposalId: string, state: ProposalConfirmationState) => void;
  saveCurrentPlanSnapshot: (name: string) => void;
  loadSavedPlanSnapshot: (planId: string) => void;
  deleteSavedPlanSnapshot: (planId: string) => void;
  importWorkspaceState: (next: WorkspaceStateV1) => void;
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

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialLoad = useMemo(() => loadWorkspaceState(), []);
  const autostart = useMemo(() => shouldAutostartFromUrl(), []);

  const [workspace, setWorkspace] = useState<WorkspaceStateV1>(() => ({
    ...initialLoad.state,
    onboardingCompleted: initialLoad.state.onboardingCompleted || autostart,
  }));
  const [corruptionNotice, setCorruptionNotice] = useState<string | null>(
    initialLoad.recoveredFromCorruption
      ? 'Previous saved browser data could not be validated and was safely reset to the default demonstration workspace.'
      : null,
  );
  const [activeView, setActiveViewState] = useState<AppViewId>(getInitialViewFromLocation);

  const [airQuality, setAirQuality] = useState<AirQualitySnapshot>(() => {
    const scenario = getDemoScenarioById(initialLoad.state.activeScenarioId);
    return scenario.forecast;
  });
  const [airQualityLoading, setAirQualityLoading] = useState(false);
  const [airQualityError, setAirQualityError] = useState<string | null>(null);
  const forecastAbortRef = useRef<AbortController | null>(null);

  const setActiveView = useCallback((view: AppViewId) => {
    setActiveViewState(view);
    if (typeof window !== 'undefined') {
      const targetPath = view === 'dashboard' ? '/' : `/${view}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ view }, '', targetPath);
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
    saveWorkspaceState(workspace);
  }, [workspace]);

  const activeHousehold = useMemo(() => {
    return (
      workspace.households.find((h) => h.id === workspace.activeHouseholdId) ??
      workspace.households[0]
    );
  }, [workspace.households, workspace.activeHouseholdId]);

  const lowerPollutionWindows = useMemo(
    () => findLowerPollutionWindows(airQuality.hourly, 2, 3),
    [airQuality.hourly],
  );

  // Deterministic RoutineShift across ALL households (single source of truth for ImpactLedger)
  const allRoutineTraces = useMemo(() => {
    return workspace.households.flatMap((hh) =>
      optimiseHouseholdRoutine(hh, airQuality.hourly, workspace.routineDecisions),
    );
  }, [workspace.households, airQuality.hourly, workspace.routineDecisions]);

  const activeRoutineTraces = useMemo(
    () => allRoutineTraces.filter((tr) => tr.householdId === activeHousehold.id),
    [allRoutineTraces, activeHousehold.id],
  );

  // Deterministic CommunitySync + FairAir across all households
  const communityOutput = useMemo(
    () =>
      generateCommunityProposals(
        workspace.households,
        airQuality.hourly,
        workspace.proposalConfirmations,
      ),
    [workspace.households, airQuality.hourly, workspace.proposalConfirmations],
  );

  // Current hour PM2.5 for IndoorShield context
  const currentHourIndex = Math.min(
    Math.max(0, new Date().getHours()),
    Math.max(0, airQuality.hourly.length - 1),
  );
  const currentPm25 = airQuality.hourly[currentHourIndex]?.pm25 ?? airQuality.hourly[8]?.pm25 ?? null;

  const indoorRecommendations = useMemo(
    () => selectIndoorRecommendations(activeHousehold, currentPm25),
    [activeHousehold, currentPm25],
  );

  const impactLedger = useMemo(
    () => buildImpactLedger(workspace.households, allRoutineTraces, communityOutput.proposals),
    [workspace.households, allRoutineTraces, communityOutput.proposals],
  );

  const setLanguage = useCallback((language: AppLanguage) => {
    setWorkspace((prev) => ({ ...prev, language, updatedAt: new Date().toISOString() }));
  }, []);

  const setActiveHouseholdId = useCallback((id: string) => {
    setWorkspace((prev) => ({ ...prev, activeHouseholdId: id }));
  }, []);

  const completeOnboarding = useCallback((loadDemo = true) => {
    setWorkspace((prev) => {
      if (!loadDemo) {
        return { ...prev, onboardingCompleted: true, updatedAt: new Date().toISOString() };
      }
      const preset = DEMO_SCENARIOS[0];
      return {
        ...prev,
        onboardingCompleted: true,
        activeScenarioId: preset.id,
        activeHouseholdId: preset.households[0].id,
        households: structuredClone(preset.households),
        routineDecisions: {},
        proposalConfirmations: {},
        updatedAt: new Date().toISOString(),
      };
    });
    if (loadDemo) {
      setAirQuality(DEMO_SCENARIOS[0].forecast);
      setAirQualityError(null);
    }
  }, []);

  const loadDemoScenario = useCallback((scenarioId?: string) => {
    const preset = getDemoScenarioById(scenarioId ?? DEMO_SCENARIOS[0].id);
    setWorkspace((prev) => ({
      ...prev,
      onboardingCompleted: true,
      activeScenarioId: preset.id,
      activeHouseholdId: preset.households[0].id,
      households: structuredClone(preset.households),
      routineDecisions: {},
      proposalConfirmations: {},
      updatedAt: new Date().toISOString(),
    }));
    setAirQuality(preset.forecast);
    setAirQualityError(null);
  }, []);

  const selectLiveLocation = useCallback(async (location: GeoLocation) => {
    forecastAbortRef.current?.abort();
    const controller = new AbortController();
    forecastAbortRef.current = controller;

    setAirQualityLoading(true);
    setAirQualityError(null);
    try {
      const snapshot = await fetchAirQualityApi(location, controller.signal);
      setAirQuality(snapshot);
      saveCachedAirQualitySnapshot(snapshot);
      setWorkspace((prev) => ({
        ...prev,
        households: prev.households.map((hh) => ({ ...hh, city: location.name })),
        updatedAt: new Date().toISOString(),
      }));
    } catch (err) {
      if (err instanceof Error && err.message.includes('cancelled')) {
        return;
      }
      const cached = loadCachedAirQualitySnapshot();
      const message =
        err instanceof Error ? err.message : 'Unable to fetch live environmental forecast.';
      setAirQualityError(message);
      if (cached) {
        setAirQuality(cached);
      } else {
        setAirQuality((prev) => ({
          ...prev,
          location,
          dataState: 'unavailable',
          isStale: true,
          notice: `Live forecast unavailable (${message}). Switch to Synthetic Demo Forecast or retry when online.`,
          hourly: [],
        }));
      }
    } finally {
      setAirQualityLoading(false);
    }
  }, []);

  const useSyntheticForecast = useCallback(() => {
    const preset = getDemoScenarioById(workspace.activeScenarioId);
    setAirQuality(preset.forecast);
    setAirQualityError(null);
  }, [workspace.activeScenarioId]);

  const updateHousehold = useCallback((updated: HouseholdProfile) => {
    setWorkspace((prev) => ({
      ...prev,
      households: prev.households.map((hh) => (hh.id === updated.id ? updated : hh)),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const addHouseholdActivity = useCallback((householdId: string, activity: ActivityItem) => {
    setWorkspace((prev) => ({
      ...prev,
      households: prev.households.map((hh) =>
        hh.id === householdId ? { ...hh, activities: [...hh.activities, activity] } : hh,
      ),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const updateHouseholdActivity = useCallback((householdId: string, activity: ActivityItem) => {
    setWorkspace((prev) => ({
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
  }, []);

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

  const applyExtractedConstraintPatch = useCallback(
    (householdId: string, patch: ExtractedConstraintPatch) => {
      setWorkspace((prev) => ({
        ...prev,
        households: prev.households.map((hh) => {
          if (hh.id !== householdId) return hh;
          const nextEquipment = {
            ...hh.equipment,
            hasHepaPurifier:
              patch.hasHepaPurifier !== null
                ? patch.hasHepaPurifier
                : hh.equipment.hasHepaPurifier,
            usesIncenseOrDhoop:
              patch.usesIncenseOrDhoop !== null
                ? patch.usesIncenseOrDhoop
                : hh.equipment.usesIncenseOrDhoop,
          };
          const nextCommunity = {
            ...hh.communityPrefs,
            voluntaryParticipation:
              patch.voluntaryParticipation !== null
                ? patch.voluntaryParticipation
                : hh.communityPrefs.voluntaryParticipation,
            maxAdditionalTimeMinutes:
              patch.maxAdditionalTimeMinutes !== null
                ? patch.maxAdditionalTimeMinutes
                : hh.communityPrefs.maxAdditionalTimeMinutes,
            maxAdditionalExposureUgH:
              patch.maxAdditionalExposureUgH !== null
                ? patch.maxAdditionalExposureUgH
                : hh.communityPrefs.maxAdditionalExposureUgH,
          };
          const nextActivities = hh.activities.map((act) => {
            const matchedUpdate = patch.activityUpdates.find((upd) => {
              const needle = upd.matchTitleOrCategory.toLowerCase();
              return (
                act.category.toLowerCase().includes(needle) ||
                act.title.toLowerCase().includes(needle)
              );
            });
            if (!matchedUpdate) return act;
            return {
              ...act,
              isFixed: matchedUpdate.isFixed !== null ? matchedUpdate.isFixed : act.isFixed,
              windowStartMinute:
                matchedUpdate.windowStartMinute !== null
                  ? matchedUpdate.windowStartMinute
                  : act.windowStartMinute,
              windowEndMinute:
                matchedUpdate.windowEndMinute !== null
                  ? matchedUpdate.windowEndMinute
                  : act.windowEndMinute,
              transportMode:
                matchedUpdate.transportMode !== null
                  ? matchedUpdate.transportMode
                  : act.transportMode,
            };
          });
          return {
            ...hh,
            budgetCategory: patch.budgetCategory ?? hh.budgetCategory,
            equipment: nextEquipment,
            communityPrefs: nextCommunity,
            activities: nextActivities,
          };
        }),
        updatedAt: new Date().toISOString(),
      }));
    },
    [],
  );

  const setRoutineDecision = useCallback((activityId: string, decision: UserDecisionState) => {
    setWorkspace((prev) => ({
      ...prev,
      routineDecisions: {
        ...prev.routineDecisions,
        [activityId]: decision,
      },
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const setProposalConfirmation = useCallback(
    (proposalId: string, state: ProposalConfirmationState) => {
      setWorkspace((prev) => ({
        ...prev,
        proposalConfirmations: {
          ...prev.proposalConfirmations,
          [proposalId]: state,
        },
        updatedAt: new Date().toISOString(),
      }));
    },
    [],
  );

  const saveCurrentPlanSnapshot = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 80);
    if (!trimmed) return;
    setWorkspace((prev) => {
      const record: SavedPlanRecord = {
        id: `plan-${Date.now()}`,
        name: trimmed,
        createdAt: new Date().toISOString(),
        scenarioLabel: getDemoScenarioById(prev.activeScenarioId).name,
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
  }, []);

  const loadSavedPlanSnapshot = useCallback((planId: string) => {
    setWorkspace((prev) => {
      const found = prev.savedPlans.find((p) => p.id === planId);
      if (!found) return prev;
      return {
        ...prev,
        activeHouseholdId: found.households[0]?.id ?? prev.activeHouseholdId,
        households: structuredClone(found.households),
        routineDecisions: { ...found.routineDecisions },
        proposalConfirmations: { ...found.proposalConfirmations },
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const deleteSavedPlanSnapshot = useCallback((planId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      savedPlans: prev.savedPlans.filter((p) => p.id !== planId),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const importWorkspaceState = useCallback((next: WorkspaceStateV1) => {
    setWorkspace({
      ...next,
      onboardingCompleted: true,
      updatedAt: new Date().toISOString(),
    });
    const preset = getDemoScenarioById(next.activeScenarioId);
    setAirQuality(preset.forecast);
  }, []);

  const resetAllLocalData = useCallback(() => {
    clearAllLocalWorkspaceData();
    const fresh = { ...createDefaultWorkspaceState(), onboardingCompleted: true };
    setWorkspace(fresh);
    setAirQuality(DEMO_SCENARIOS[0].forecast);
    setAirQualityError(null);
  }, []);

  const value: AppContextValue = {
    activeView,
    setActiveView,
    workspace,
    t: TRANSLATIONS[workspace.language],
    setLanguage,
    activeHousehold,
    setActiveHouseholdId,
    airQuality,
    airQualityLoading,
    airQualityError,
    corruptionNotice,
    dismissCorruptionNotice: () => setCorruptionNotice(null),
    lowerPollutionWindows,
    activeRoutineTraces,
    allRoutineTraces,
    communityProposals: communityOutput.proposals,
    indoorRecommendations,
    impactLedger,
    completeOnboarding,
    loadDemoScenario,
    selectLiveLocation,
    useSyntheticForecast,
    updateHousehold,
    addHouseholdActivity,
    updateHouseholdActivity,
    deleteHouseholdActivity,
    applyExtractedConstraintPatch,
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
