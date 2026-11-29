import type {
  ActivityItem,
  FairAirResult,
  FairAirViolation,
  HouseholdProfile,
  HourlyForecastPoint,
  ParticipantBurden,
} from '../../../shared/schemas/domain';
import { activityInterval, overlaps, type ScheduleInterval } from '../plan/schedule';
import { collectVehicleJourneys, consolidationDistance, type VehicleJourney } from '../plan/journeys';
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
  reserved?: readonly ScheduleInterval[];
  priorBurden?: { time: number; exposure: number };
  baselineJourneys?: readonly VehicleJourney[];
  distance?: ReturnType<typeof consolidationDistance>;
  scope?: 'community' | 'household';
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
    scope = 'community',
    reserved = carrierHousehold.activities.map((activity) => activityInterval(activity)),
    priorBurden = { time: 0, exposure: 0 },
    baselineJourneys = collectVehicleJourneys([...householdsById.values()].flatMap((household) => household.activities)),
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
    if (scope === 'community' && !hh.communityPrefs.voluntaryParticipation) {
      violations.push({
        code: 'CONSENT_REQUIRED',
        householdId: hh.id,
        message: `${hh.anonymousLabel} has not opted into voluntary community errand sharing.`,
      });
    }
    if (scope === 'community' && !hh.communityPrefs.adultManagedConfirmed) {
      violations.push({
        code: 'ADULT_CONFIRMATION_REQUIRED',
        householdId: hh.id,
        message: `${hh.anonymousLabel} has not confirmed adult-managed participation.`,
      });
    }
  }

  const distance = input.distance ?? consolidationDistance(carrierActivity, includedActivities, baselineJourneys);
  if (distance.kmSaved === null || includedActivities.some((activity) =>
    activity.roundTripKm === null && activity.transportMode !== 'walk' && activity.transportMode !== 'cycle' && activity.transportMode !== 'none')) {
    violations.push({ code: 'INSUFFICIENT_DATA', householdId: carrierHousehold.id, message: 'The declared vehicle journey distances are incomplete or inconsistent.' });
  } else if (distance.kmSaved <= 0) {
    violations.push({ code: 'NO_DISTANCE_SAVING', householdId: carrierHousehold.id, message: 'This bundle does not avoid any declared vehicle distance.', actualValue: distance.kmSaved, limitValue: 0, unit: 'km' });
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
  if (priorBurden.time + carrierAdditionalTime > carrierHousehold.communityPrefs.maxAdditionalTimeMinutes) {
    violations.push({
      code: 'TIME_LIMIT_EXCEEDED',
      householdId: carrierHousehold.id,
      message: `Additional time burden (${priorBurden.time + carrierAdditionalTime} min today) exceeds ${carrierHousehold.anonymousLabel}'s permitted limit (${carrierHousehold.communityPrefs.maxAdditionalTimeMinutes} min).`,
      actualValue: priorBurden.time + carrierAdditionalTime,
      limitValue: carrierHousehold.communityPrefs.maxAdditionalTimeMinutes,
      unit: 'min',
    });
  }

  const proposedDuration = carrierActivity.durationMinutes + handlingExtraTime;
  const carrierSlot = activityInterval(carrierActivity, scheduledStartMinute, proposedDuration);
  if (carrierActivity.isFixed || extraErrands.some((activity) => activity.isFixed)) {
    violations.push({ code: 'FIXED_COMMITMENT_CONFLICT', householdId: carrierHousehold.id, message: 'Fixed commitments cannot be moved, extended, or delegated.' });
  }
  if (includedActivities.some((activity) =>
    scheduledStartMinute < activity.windowStartMinute || carrierSlot.end > activity.windowEndMinute)) {
    violations.push({ code: 'FIXED_COMMITMENT_CONFLICT', householdId: carrierHousehold.id, message: 'The consolidated trip must fit every participating errand window.' });
  }
  if (includedActivities.some((activity) =>
    activity.environment !== 'outdoor' || !activity.errandCompatible ||
    !activity.destinationId || activity.destinationId !== carrierActivity.destinationId ||
    !activity.handoffVerified || householdsById.get(activity.householdId)?.city.trim().toLowerCase() !== carrierHousehold.city.trim().toLowerCase() ||
    (scope === 'household' && activity.householdId !== carrierHousehold.id))) {
    violations.push({ code: 'HANDOFF_UNVERIFIED', householdId: carrierHousehold.id, message: 'Confirm the shared venue, fulfilment and hand-off with no extra vehicle travel for each errand.' });
  }
  const includedIds = new Set(includedActivities.map((activity) => activity.id));
  if (reserved.some((interval) => !includedIds.has(interval.activityId) && overlaps(carrierSlot, interval))) {
    violations.push({ code: 'SCHEDULE_CONFLICT', householdId: carrierHousehold.id, message: 'The carrier would overlap a retained activity, routine revision or already reserved journey, including travel buffers.' });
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
    if (round2(priorBurden.exposure + additionalExposureUgH) > carrierHousehold.communityPrefs.maxAdditionalExposureUgH) {
      violations.push({
        code: 'EXPOSURE_LIMIT_EXCEEDED',
        householdId: carrierHousehold.id,
        message: `Additional outdoor exposure burden (${round2(priorBurden.exposure + additionalExposureUgH)} µg·h/m³ today) exceeds ${carrierHousehold.anonymousLabel}'s explicit limit (${carrierHousehold.communityPrefs.maxAdditionalExposureUgH} µg·h/m³).`,
        actualValue: round2(priorBurden.exposure + additionalExposureUgH),
        limitValue: carrierHousehold.communityPrefs.maxAdditionalExposureUgH,
        unit: 'µg·h/m³',
      });
    }
  }

  if ((carrierActivity.transportMode === 'walk' || carrierActivity.transportMode === 'cycle' || carrierActivity.isExertionOutdoor) &&
    proposedCarrierExp.averagePm25 !== null && proposedCarrierExp.averagePm25 >= 100) {
    violations.push({ code: 'EXPOSURE_LIMIT_EXCEEDED', householdId: carrierHousehold.id, message: 'Additional outdoor handling is withheld for active travel in severe modelled pollution.' });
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
    if (!hh || hh.id === carrierHousehold.id) continue;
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
