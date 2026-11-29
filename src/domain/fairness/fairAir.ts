import type {
  ActivityItem,
  FairAirResult,
  FairAirViolation,
  HouseholdProfile,
  HourlyForecastPoint,
  ParticipantBurden,
} from '../../../shared/schemas/domain';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { calculateExposureProxy, round2 } from '../exposure/exposureProxy';

/**
 * Deterministic handling overhead added to a carrier per extra household errand consolidated.
 * Represents pickup/hand-off/billing time in minutes.
 */
export const EXTRA_ERRAND_HANDLING_MINUTES = 8;

/**
 * Portion of handling overhead spent outdoors (e.g. market loading / gate hand-off).
 */
export const EXTRA_ERRAND_OUTDOOR_MINUTES = 6;

export interface FairAirEvaluationInput {
  carrierHousehold: HouseholdProfile;
  carrierActivity: ActivityItem;
  includedActivities: readonly ActivityItem[];
  householdsById: ReadonlyMap<string, HouseholdProfile>;
  scheduledStartMinute: number;
  hourly: readonly HourlyForecastPoint[];
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Independent Fairness & Feasibility Guard (Module 5 — FairAir).
 *
 * Mandatory hard-constraint validation layer. Emission savings can NEVER override any violation.
 * Returns machine-readable violation codes and per-participant burden calculations.
 */
export function evaluateFairAir(input: FairAirEvaluationInput): FairAirResult {
  const {
    carrierHousehold,
    carrierActivity,
    includedActivities,
    householdsById,
    scheduledStartMinute,
    hourly,
  } = input;

  const violations: FairAirViolation[] = [];
  const participantBurdens: ParticipantBurden[] = [];

  // 1. Duplicate assignment check
  const seenActivityIds = new Set<string>();
  for (const act of includedActivities) {
    if (seenActivityIds.has(act.id)) {
      violations.push({
        code: 'DUPLICATE_ASSIGNMENT',
        householdId: act.householdId,
        message: `Errand "${act.title}" was assigned more than once in the same proposal.`,
      });
    }
    seenActivityIds.add(act.id);
  }

  // Ensure carrier's own errand is included
  const carrierIncluded = includedActivities.some((a) => a.id === carrierActivity.id);
  if (!carrierIncluded) {
    violations.push({
      code: 'ESSENTIAL_ERRAND_UNFULFILLED',
      householdId: carrierHousehold.id,
      message: `Carrier's own planned errand "${carrierActivity.title}" is missing from the consolidated group.`,
    });
  }

  // 2. Participation consent & adult management checks across ALL participating households
  const involvedHouseholds = new Map<string, HouseholdProfile>();
  involvedHouseholds.set(carrierHousehold.id, carrierHousehold);
  for (const act of includedActivities) {
    const hh = householdsById.get(act.householdId);
    if (!hh) {
      violations.push({
        code: 'INSUFFICIENT_DATA',
        householdId: act.householdId,
        message: `Household profile ${act.householdId} could not be resolved for fairness validation.`,
      });
      continue;
    }
    involvedHouseholds.set(hh.id, hh);
  }

  for (const hh of involvedHouseholds.values()) {
    if (!hh.communityPrefs.voluntaryParticipation) {
      violations.push({
        code: 'CONSENT_REQUIRED',
        householdId: hh.id,
        message: `${hh.anonymousLabel} has not opted into voluntary community errand sharing.`,
      });
    }
    if (!hh.communityPrefs.adultManagedConfirmed) {
      violations.push({
        code: 'ADULT_CONFIRMATION_REQUIRED',
        householdId: hh.id,
        message: `${hh.anonymousLabel} has not confirmed adult-managed participation.`,
      });
    }
  }

  // 3. Declared road distance data completeness & genuine positive vehicle distance saving
  const hasMissingDistance = includedActivities.some(
    (a) => a.roundTripKm === null || !Number.isFinite(a.roundTripKm),
  );
  if (hasMissingDistance) {
    const missingAct = includedActivities.find((a) => a.roundTripKm === null);
    violations.push({
      code: 'INSUFFICIENT_DATA',
      householdId: missingAct?.householdId ?? carrierHousehold.id,
      message: `Declared round-trip road distance is missing for "${missingAct?.title ?? 'an included errand'}". SmogSync never invents road distances.`,
    });
  } else {
    const baselineMotorizedKm = round2(
      includedActivities.reduce((sum, a) => {
        const isMotorized = EMISSION_FACTORS[a.transportMode].countsAsMotorizedVehicleTrip;
        return sum + (isMotorized ? (a.roundTripKm ?? 0) : 0);
      }, 0),
    );
    const carrierIsMotorized = EMISSION_FACTORS[carrierActivity.transportMode].countsAsMotorizedVehicleTrip;
    const proposedMotorizedKm = carrierIsMotorized ? round2(carrierActivity.roundTripKm ?? 0) : 0;
    const kmSaved = round2(baselineMotorizedKm - proposedMotorizedKm);

    if (kmSaved <= 0) {
      violations.push({
        code: 'NO_DISTANCE_SAVING',
        householdId: carrierHousehold.id,
        message: `Consolidating these errands yields ${kmSaved} km motorized vehicle distance reduction (must be strictly positive).`,
        actualValue: kmSaved,
        limitValue: 0.1,
        unit: 'km',
      });
    }
  }

  // 4. Carrier burden calculations
  const extraErrands = includedActivities.filter((a) => a.id !== carrierActivity.id);
  const extraErrandsCount = extraErrands.length;
  const totalLoadUnits = includedActivities.reduce((sum, a) => sum + a.loadUnits, 0);

  const handlingExtraTime = extraErrandsCount * EXTRA_ERRAND_HANDLING_MINUTES;
  const carrierAdditionalTime = handlingExtraTime;

  // Capacity check
  if (totalLoadUnits > carrierHousehold.communityPrefs.carryingCapacityUnits) {
    violations.push({
      code: 'CAPACITY_EXCEEDED',
      householdId: carrierHousehold.id,
      message: `Combined errand load (${totalLoadUnits} units) exceeds ${carrierHousehold.anonymousLabel}'s declared carrying capacity (${carrierHousehold.communityPrefs.carryingCapacityUnits} units).`,
      actualValue: totalLoadUnits,
      limitValue: carrierHousehold.communityPrefs.carryingCapacityUnits,
      unit: 'load units',
    });
  }

  // Additional time limit check
  if (carrierAdditionalTime > carrierHousehold.communityPrefs.maxAdditionalTimeMinutes) {
    violations.push({
      code: 'TIME_LIMIT_EXCEEDED',
      householdId: carrierHousehold.id,
      message: `Additional time burden (${carrierAdditionalTime} min) exceeds ${carrierHousehold.anonymousLabel}'s permitted limit (${carrierHousehold.communityPrefs.maxAdditionalTimeMinutes} min).`,
      actualValue: carrierAdditionalTime,
      limitValue: carrierHousehold.communityPrefs.maxAdditionalTimeMinutes,
      unit: 'min',
    });
  }

  // Fixed commitment & window conflict checks for carrier
  const proposedDuration = carrierActivity.durationMinutes + handlingExtraTime;
  const proposedEnd = scheduledStartMinute + proposedDuration;

  if (
    scheduledStartMinute < carrierActivity.windowStartMinute ||
    proposedEnd > carrierActivity.windowEndMinute
  ) {
    violations.push({
      code: 'FIXED_COMMITMENT_CONFLICT',
      householdId: carrierHousehold.id,
      message: `Consolidated trip (${scheduledStartMinute}–${proposedEnd} min) falls outside ${carrierHousehold.anonymousLabel}'s allowed window.`,
    });
  }

  for (const otherAct of carrierHousehold.activities) {
    if (otherAct.id === carrierActivity.id) continue;
    if (!otherAct.isFixed) continue;
    const fixedStart = Math.max(0, otherAct.startMinute - otherAct.travelBufferMinutes);
    const fixedEnd = otherAct.startMinute + otherAct.durationMinutes + otherAct.travelBufferMinutes;
    const candStart = Math.max(0, scheduledStartMinute - carrierActivity.travelBufferMinutes);
    const candEnd = proposedEnd + carrierActivity.travelBufferMinutes;
    if (intervalsOverlap(candStart, candEnd, fixedStart, fixedEnd)) {
      violations.push({
        code: 'FIXED_COMMITMENT_CONFLICT',
        householdId: carrierHousehold.id,
        message: `Consolidated errand conflicts with ${carrierHousehold.anonymousLabel}'s fixed commitment "${otherAct.title}".`,
      });
    }
  }

  // Additional outdoor exposure proxy check for carrier
  const baselineCarrierExp = calculateExposureProxy(
    carrierActivity.startMinute,
    carrierActivity.durationMinutes,
    hourly,
  );
  const extraOutdoorMinutes = extraErrandsCount * EXTRA_ERRAND_OUTDOOR_MINUTES;
  const proposedCarrierExp = calculateExposureProxy(
    scheduledStartMinute,
    carrierActivity.durationMinutes + extraOutdoorMinutes,
    hourly,
  );

  let additionalExposureUgH: number | null = null;
  if (!baselineCarrierExp.valid || !proposedCarrierExp.valid || baselineCarrierExp.exposureUgH === null || proposedCarrierExp.exposureUgH === null) {
    violations.push({
      code: 'INSUFFICIENT_DATA',
      householdId: carrierHousehold.id,
      message: `Cannot verify carrier outdoor exposure fairness because hourly PM2.5 forecast data is missing for the scheduled period.`,
    });
  } else {
    // Net change in carrier outdoor exposure proxy: positive means extra burden, negative means lower exposure due to better window!
    additionalExposureUgH = round2(
      Math.max(0, proposedCarrierExp.exposureUgH - baselineCarrierExp.exposureUgH),
    );
    if (additionalExposureUgH > carrierHousehold.communityPrefs.maxAdditionalExposureUgH) {
      violations.push({
        code: 'EXPOSURE_LIMIT_EXCEEDED',
        householdId: carrierHousehold.id,
        message: `Additional outdoor exposure burden (${additionalExposureUgH} µg·h/m³) exceeds ${carrierHousehold.anonymousLabel}'s explicit limit (${carrierHousehold.communityPrefs.maxAdditionalExposureUgH} µg·h/m³).`,
        actualValue: additionalExposureUgH,
        limitValue: carrierHousehold.communityPrefs.maxAdditionalExposureUgH,
        unit: 'µg·h/m³',
      });
    }
  }

  const carrierViolations = violations.filter((v) => v.householdId === carrierHousehold.id);
  participantBurdens.push({
    householdId: carrierHousehold.id,
    householdLabel: carrierHousehold.anonymousLabel,
    role: 'carrier',
    additionalTimeMinutes: carrierAdditionalTime,
    additionalExposureUgH,
    extraErrandsCount,
    totalLoadUnits,
    carryingCapacityUnits: carrierHousehold.communityPrefs.carryingCapacityUnits,
    withinLimits: carrierViolations.length === 0,
  });

  // Beneficiaries (households whose trips are avoided -> 0 additional time/exposure burden)
  for (const act of extraErrands) {
    const hh = householdsById.get(act.householdId);
    if (!hh) continue;
    const hhViolations = violations.filter((v) => v.householdId === hh.id);
    participantBurdens.push({
      householdId: hh.id,
      householdLabel: hh.anonymousLabel,
      role: 'beneficiary',
      additionalTimeMinutes: 0,
      additionalExposureUgH: 0,
      extraErrandsCount: 0,
      totalLoadUnits: act.loadUnits,
      carryingCapacityUnits: hh.communityPrefs.carryingCapacityUnits,
      withinLimits: hhViolations.length === 0,
    });
  }

  return {
    passed: violations.length === 0,
    violations,
    participantBurdens,
  };
}
