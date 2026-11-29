import { validTimeZone } from '../forecastTime.js';
import { z } from 'zod';

export const MAX_HOUSEHOLDS = 20;
export const MAX_ACTIVITIES_PER_HOUSEHOLD = 25;
export const MAX_TOTAL_ACTIVITIES = 100;

export const TransportModeSchema = z.enum([
  'walk',
  'cycle',
  'two_wheeler',
  'petrol_car',
  'cng_car',
  'electric_vehicle',
  'public_transit',
  'none',
]);
export type TransportMode = z.infer<typeof TransportModeSchema>;

export const BudgetCategorySchema = z.enum([
  'zero_budget',
  'low_budget',
  'moderate_budget',
  'flexible_budget',
]);
export type BudgetCategory = z.infer<typeof BudgetCategorySchema>;

export const ActivityCategorySchema = z.enum([
  'office_commute',
  'grocery',
  'pharmacy',
  'school_drop',
  'exercise',
  'local_errand',
  'medical',
  'other',
]);
export type ActivityCategory = z.infer<typeof ActivityCategorySchema>;

export const CookingFuelSchema = z.enum([
  'lpg_png',
  'electric_induction',
  'biomass_other',
  'unspecified',
]);
export type CookingFuel = z.infer<typeof CookingFuelSchema>;

export const GeoLocationSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  admin1: z.string().max(120).optional(),
  country: z.string().min(1).max(80),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().min(1).max(80).refine(validTimeZone, 'Use a valid IANA time zone.'),
});
export type GeoLocation = z.infer<typeof GeoLocationSchema>;

export const HourlyForecastPointSchema = z.object({
  timestamp: z.string().min(1),
  epochMs: z.number().int().optional(),
  hourOfDay: z.number().int().min(0).max(23),
  dayOffset: z.number().int().min(0).max(3).default(0),
  pm25: z.number().min(0).max(2500).nullable(),
  pm10: z.number().min(0).max(3500).nullable(),
  usAqi: z.number().min(0).max(1000).nullable(),
});
export type HourlyForecastPoint = z.infer<typeof HourlyForecastPointSchema>;

export const AirQualityDataStateSchema = z.enum(['live', 'cached', 'demo', 'unavailable']);
export type AirQualityDataState = z.infer<typeof AirQualityDataStateSchema>;

export const AirQualitySnapshotSchema = z.object({
  location: GeoLocationSchema,
  dataState: AirQualityDataStateSchema,
  source: z.string(),
  attribution: z.string(),
  forecastTimestamp: z.string(),
  referenceTimestamp: z.string().optional(),
  retrievedAt: z.string(),
  isStale: z.boolean(),
  notice: z.string(),
  hourly: z.array(HourlyForecastPointSchema).max(50),
});
export type AirQualitySnapshot = z.infer<typeof AirQualitySnapshotSchema>;

export const HouseholdEquipmentSchema = z.object({
  hasHepaPurifier: z.boolean(),
  hasKitchenExhaust: z.boolean(),
  hasCrossVentilation: z.boolean(),
  hasN95Masks: z.boolean(),
  hasDampMop: z.boolean(),
  usesIncenseOrDhoop: z.boolean(),
  cookingFuel: CookingFuelSchema,
});
export type HouseholdEquipment = z.infer<typeof HouseholdEquipmentSchema>;

export const CommunityPreferencesSchema = z.object({
  voluntaryParticipation: z.boolean(),
  adultManagedConfirmed: z.boolean(),
  maxAdditionalTimeMinutes: z.number().int().min(0).max(120),
  // Default to 0 so extra outdoor exposure burden is rejected unless explicitly permitted
  maxAdditionalExposureUgH: z.number().min(0).max(500),
  carryingCapacityUnits: z.number().int().min(1).max(15),
});
export type CommunityPreferences = z.infer<typeof CommunityPreferencesSchema>;

export const ActivityItemSchema = z.object({
  id: z.string().min(1).max(64),
  householdId: z.string().min(1).max(64),
  title: z.string().min(1).max(100),
  category: ActivityCategorySchema,
  environment: z.enum(['indoor', 'outdoor']),
  isFixed: z.boolean(),
  isEssential: z.boolean(),
  startMinute: z.number().int().min(0).max(1439),
  durationMinutes: z.number().int().min(5).max(480),
  windowStartMinute: z.number().int().min(0).max(1439),
  windowEndMinute: z.number().int().min(0).max(1919),
  travelBufferMinutes: z.number().int().min(0).max(120),
  transportMode: TransportModeSchema,
  roundTripKm: z.number().min(0).max(200).nullable(),
  destinationId: z.string().max(64).nullable(),
  destinationLabel: z.string().max(100),
  errandCompatible: z.boolean(),
  journeyId: z.string().trim().min(1).max(64).optional(),
  handoffVerified: z.boolean().optional(),
  loadUnits: z.number().int().min(0).max(10),
  isExertionOutdoor: z.boolean(),
}).refine((activity) => activity.windowEndMinute > activity.windowStartMinute &&
  (activity.isFixed || activity.windowEndMinute - activity.windowStartMinute >= activity.durationMinutes),
  { path: ['windowEndMinute'], message: 'The allowed activity window must fit the duration.' });
export type ActivityItem = z.infer<typeof ActivityItemSchema>;

export const HouseholdProfileSchema = z.object({
  id: z.string().min(1).max(64),
  anonymousLabel: z.string().min(1).max(64),
  city: z.string().min(1).max(80),
  memberCount: z.number().int().min(1).max(15),
  priorities: z.array(z.string().min(1).max(60)).max(6),
  budgetCategory: BudgetCategorySchema,
  equipment: HouseholdEquipmentSchema,
  communityPrefs: CommunityPreferencesSchema,
  activities: z.array(ActivityItemSchema).max(MAX_ACTIVITIES_PER_HOUSEHOLD),
});
export type HouseholdProfile = z.infer<typeof HouseholdProfileSchema>;

export const RoutineDecisionStatusSchema = z.enum([
  'rescheduled',
  'kept_fixed',
  'kept_optimal',
  'kept_indoor',
  'kept_insufficient_data',
  'kept_no_better_slot',
]);
export type RoutineDecisionStatus = z.infer<typeof RoutineDecisionStatusSchema>;

export const UserDecisionStateSchema = z.enum(['pending', 'accepted', 'rejected']);
export type UserDecisionState = z.infer<typeof UserDecisionStateSchema>;

export interface RoutineDecisionTrace {
  activityId: string;
  householdId: string;
  title: string;
  category: ActivityCategory;
  environment: 'indoor' | 'outdoor';
  isFixed: boolean;
  isEssential: boolean;
  status: RoutineDecisionStatus;
  baselineStartMinute: number;
  proposedStartMinute: number;
  durationMinutes: number;
  baselineExposureUgH: number | null;
  proposedExposureUgH: number | null;
  exposureDeltaUgH: number | null;
  scheduleShiftMinutes: number;
  constraintsChecked: string[];
  reason: string;
  rejectedAlternativesCount: number;
  exertionAdvisory: string | null;
  userDecision: UserDecisionState;
  revision?: string;
  confirmationBlocked?: boolean;
}

export const FairAirViolationCodeSchema = z.enum([
  'CONSENT_REQUIRED',
  'ADULT_CONFIRMATION_REQUIRED',
  'TIME_LIMIT_EXCEEDED',
  'EXPOSURE_LIMIT_EXCEEDED',
  'CAPACITY_EXCEEDED',
  'FIXED_COMMITMENT_CONFLICT',
  'INSUFFICIENT_DATA',
  'NO_DISTANCE_SAVING',
  'ESSENTIAL_ERRAND_UNFULFILLED',
  'DUPLICATE_ASSIGNMENT',
  'HANDOFF_UNVERIFIED',
  'SCHEDULE_CONFLICT',
]);
export type FairAirViolationCode = z.infer<typeof FairAirViolationCodeSchema>;

export interface FairAirViolation {
  code: FairAirViolationCode;
  householdId: string;
  message: string;
  actualValue?: number | null;
  limitValue?: number | null;
  unit?: string;
}

export interface ParticipantBurden {
  householdId: string;
  householdLabel: string;
  role: 'carrier' | 'beneficiary';
  additionalTimeMinutes: number;
  additionalExposureUgH: number | null;
  extraErrandsCount: number;
  totalLoadUnits: number;
  carryingCapacityUnits: number;
  withinLimits: boolean;
}

export interface FairAirResult {
  passed: boolean;
  violations: FairAirViolation[];
  participantBurdens: ParticipantBurden[];
}

export const ProposalConfirmationStateSchema = z.enum([
  'unconfirmed',
  'confirmed_locally',
  'declined',
]);
export type ProposalConfirmationState = z.infer<typeof ProposalConfirmationStateSchema>;

export interface ConsolidationIncludedErrand {
  activityId: string;
  householdId: string;
  householdLabel: string;
  title: string;
  originalRoundTripKm: number | null;
  originalTransportMode: TransportMode;
  loadUnits: number;
  isEssential: boolean;
}

export interface ConsolidationProposal {
  id: string;
  destinationId: string;
  destinationLabel: string;
  carrierHouseholdId: string;
  carrierHouseholdLabel: string;
  carrierActivityId: string;
  carrierTransportMode: TransportMode;
  includedErrands: ConsolidationIncludedErrand[];
  scheduledStartMinute: number;
  scheduledEndMinute: number;
  carrierOutdoorMinutes: number;
  carrierExposureUgH: number | null;
  tailpipeCo2SavedKg: number | null;
  revision: string;
  scope: 'community' | 'household';
  baselineTotalKm: number | null;
  proposedTotalKm: number | null;
  kmSaved: number | null;
  tripsAvoided: number;
  status: 'accepted_eligible' | 'rejected_fairness' | 'rejected_no_savings' | 'rejected_insufficient_data';
  fairness: FairAirResult;
  localConfirmation: ProposalConfirmationState;
  rationale: string;
}

export interface IndoorRecommendation {
  id: string;
  version: string;
  title: string;
  description: string;
  category: 'source_control' | 'ventilation' | 'filtration' | 'cleaning' | 'behavioral';
  applicableConditions: string[];
  requiredResources: string[];
  budgetCategory: BudgetCategory;
  qualitativeMechanism: string;
  preconditions: string[];
  contraindications: string[];
  sourceTitle: string;
  sourceUrl: string;
  evidenceLimitations: string;
}

export interface EligibleIndoorRecommendation extends IndoorRecommendation {
  priorityRank: number;
  matchReason: string;
  usesExistingResources: boolean;
  tradeoffNote: string | null;
}

export interface ImpactMetricsSnapshot {
  baselineVehicleTrips: number;
  proposedVehicleTrips: number;
  tripsAvoided: number;
  baselineVehicleKm: number;
  proposedVehicleKm: number;
  distanceDifferenceKm: number;
  baselineExposureUgH: number | null;
  proposedExposureUgH: number | null;
  exposureDifferenceUgH: number | null;
  exposurePercentChange: number | null;
  eligibleProposalsCount: number;
  confirmedProposalsCount: number;
  illustrativeCo2SavedKg: number | null;
  co2CalculationCoverageNote: string;
}

export interface ImpactLedgerReport {
  potential: ImpactMetricsSnapshot;
  confirmed: ImpactMetricsSnapshot;
  unmeasuredActualNote: string;
  participantBurdens: ParticipantBurden[];
  missingDistanceErrandsCount: number;
  missingForecastActivitiesCount: number;
}

export const ForecastSelectionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('demo'), scenarioId: z.string().max(64) }),
  z.object({ kind: z.literal('live'), location: GeoLocationSchema }),
  z.object({ kind: z.literal('personal') }),
]);

const DecisionRecordSchema = z.record(z.string().max(160), UserDecisionStateSchema)
  .refine((record) => Object.keys(record).length <= 1000, 'Too many routine decision records.');
const ConfirmationRecordSchema = z.record(z.string().max(160), ProposalConfirmationStateSchema)
  .refine((record) => Object.keys(record).length <= 400, 'Too many journey confirmation records.');

function validHouseholdEntries(households: HouseholdProfile[]): boolean {
  const householdIds = new Set<string>();
  const activityIds = new Set<string>();
  for (const household of households) {
    if (householdIds.has(household.id)) return false;
    householdIds.add(household.id);
    const journeys = new Map<string, ActivityItem>();
    for (const activity of household.activities) {
      if (activity.householdId !== household.id || activityIds.has(activity.id)) return false;
      activityIds.add(activity.id);
      if (!activity.journeyId) continue;
      const shared = journeys.get(activity.journeyId);
      if (shared && (shared.transportMode !== activity.transportMode || shared.roundTripKm !== activity.roundTripKm)) return false;
      journeys.set(activity.journeyId, activity);
    }
  }
  return true;
}

const WorkspaceHouseholdsSchema = z.array(HouseholdProfileSchema).min(1).max(MAX_HOUSEHOLDS)
  .refine(validHouseholdEntries, 'Household and activity IDs must be unique, activities must belong to their household, and linked journeys must agree on mode and distance.');

export const SavedPlanRecordSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  createdAt: z.string(),
  scenarioLabel: z.string().max(100),
  city: z.string().max(80),
  activeHouseholdId: z.string().max(64).optional(),
  forecastSelection: ForecastSelectionSchema.optional(),
  forecast: AirQualitySnapshotSchema.optional(),
  methodology: z.string().max(80).optional(),
  plannedAt: z.number().int().min(0).max(8.64e15).optional(),
  forecastRevision: z.string().max(80).optional(),
  households: WorkspaceHouseholdsSchema,
  routineDecisions: DecisionRecordSchema,
  proposalConfirmations: ConfirmationRecordSchema,
}).refine((record) => !record.activeHouseholdId || record.households.some((household) => household.id === record.activeHouseholdId),
  { path: ['activeHouseholdId'], message: 'The saved active household must exist.' });
export type SavedPlanRecord = z.infer<typeof SavedPlanRecordSchema>;

export const WorkspaceStateV1Schema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string(),
  language: z.enum(['en', 'hi']),
  onboardingCompleted: z.boolean(),
  activeScenarioId: z.string().min(1).max(64),
  forecastSelection: ForecastSelectionSchema.optional(),
  activeHouseholdId: z.string().min(1).max(64),
  households: WorkspaceHouseholdsSchema,
  routineDecisions: DecisionRecordSchema,
  proposalConfirmations: ConfirmationRecordSchema,
  savedPlans: z.array(SavedPlanRecordSchema).max(12),
}).refine((workspace) => workspace.households.some((household) => household.id === workspace.activeHouseholdId),
  { path: ['activeHouseholdId'], message: 'The active household must exist.' })
  .refine((workspace) => new Set(workspace.savedPlans.map((plan) => plan.id)).size === workspace.savedPlans.length,
    { path: ['savedPlans'], message: 'Saved plan identifiers must be unique.' });
export type WorkspaceStateV1 = z.infer<typeof WorkspaceStateV1Schema>;

export const SYNCMIND_LIMITS = {
  note: 1200, question: 600, patchSummary: 400, activityUpdates: 8, answer: 2400,
  routines: 25, communities: 20, violationCodes: 10, approvedIndoorIds: 15,
} as const;

// SyncMind API schemas
export const ExtractConstraintsRequestSchema = z.object({
  text: z.string().trim().min(5).max(SYNCMIND_LIMITS.note),
  currentCity: z.string().max(80).optional(),
});
export type ExtractConstraintsRequest = z.infer<typeof ExtractConstraintsRequestSchema>;

export const ExtractedConstraintPatchSchema = z.object({
  summary: z.string().max(SYNCMIND_LIMITS.patchSummary),
  budgetCategory: BudgetCategorySchema.nullable(),
  hasHepaPurifier: z.boolean().nullable(),
  usesIncenseOrDhoop: z.boolean().nullable(),
  voluntaryParticipation: z.boolean().nullable(),
  maxAdditionalTimeMinutes: z.number().int().min(0).max(120).nullable(),
  maxAdditionalExposureUgH: z.number().min(0).max(500).nullable(),
  activityUpdates: z.array(
    z.object({
      matchTitleOrCategory: z.string().min(1).max(80),
      isFixed: z.boolean().nullable(),
      windowStartMinute: z.number().int().min(0).max(1439).nullable(),
      windowEndMinute: z.number().int().min(0).max(1439).nullable(),
      transportMode: TransportModeSchema.nullable(),
    }),
  ).max(SYNCMIND_LIMITS.activityUpdates),
  warnings: z.array(z.string().max(240)).max(6),
});
export type ExtractedConstraintPatch = z.infer<typeof ExtractedConstraintPatchSchema>;

export const ExplainPlanRequestSchema = z.object({
  question: z.string().trim().min(3).max(SYNCMIND_LIMITS.question),
  language: z.enum(['en', 'hi']).default('en'),
  planContext: z.object({
    city: z.string().max(80),
    dataState: AirQualityDataStateSchema,
    currentPm25: z.number().nullable(),
    currentUsAqi: z.number().nullable(),
    routineSummaries: z.array(
      z.object({
        title: z.string().max(100),
        status: RoutineDecisionStatusSchema,
        baselineStartMinute: z.number().int(),
        proposedStartMinute: z.number().int(),
        exposureDeltaUgH: z.number().nullable(),
        reason: z.string().max(300),
      }),
    ).max(SYNCMIND_LIMITS.routines),
    communitySummaries: z.array(
      z.object({
        destinationLabel: z.string().max(100),
        status: z.string().max(40),
        kmSaved: z.number().nullable(),
        tripsAvoided: z.number().int(),
        violationCodes: z.array(FairAirViolationCodeSchema).max(SYNCMIND_LIMITS.violationCodes),
        rationale: z.string().max(320),
      }),
    ).max(SYNCMIND_LIMITS.communities),
    approvedIndoorIds: z.array(z.string().max(40)).max(SYNCMIND_LIMITS.approvedIndoorIds),
    omittedCount: z.number().int().min(0).max(5000).optional(),
    potentialKmSaved: z.number(),
    confirmedKmSaved: z.number(),
  }),
});
export type ExplainPlanRequest = z.infer<typeof ExplainPlanRequestSchema>;

export const ExplainPlanResponseSchema = z.object({
  mode: z.enum(['gemini', 'deterministic_fallback']),
  modelUsed: z.string().nullable(),
  answer: z.string().max(SYNCMIND_LIMITS.answer),
  referencedIndoorIds: z.array(z.string().max(40)).max(8),
  assumptionsAndLimits: z.array(z.string().max(280)).max(6),
  fallbackReason: z.string().max(240).nullable(),
});
export type ExplainPlanResponse = z.infer<typeof ExplainPlanResponseSchema>;
