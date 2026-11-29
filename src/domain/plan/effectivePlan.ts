import type {
  ActivityItem, ConsolidationProposal, HouseholdProfile, HourlyForecastPoint,
  ParticipantBurden, ProposalConfirmationState, RoutineDecisionTrace, UserDecisionState,
} from '../../../shared/schemas/domain';
import { round2 } from '../exposure/exposureProxy';
import { generateCommunityProposals } from '../matching/communitySync';
import { optimiseHouseholdRoutine } from '../scheduling/routineShift';
import { collectVehicleJourneys, journeyIdentity, type VehicleJourney } from './journeys';
import { forecastRevision } from './revision';
import { activityInterval, validateSchedule, type ScheduleInterval, type ScheduleViolation } from './schedule';

interface EffectiveActivity {
  original: ActivityItem;
  interval: ScheduleInterval | null;
  fulfilledByActivityId: string | null;
  baselineExposureUgH: number | null;
  proposedExposureUgH: number | null;
  effectiveJourneyId: string;
  revision: string | null;
}

export interface PlanProjection {
  activities: EffectiveActivity[];
  journeys: VehicleJourney[];
  participantBurdens: ParticipantBurden[];
  proposals: ConsolidationProposal[];
  violations: ScheduleViolation[];
}

export interface EffectivePlan {
  originalActivities: ActivityItem[];
  baselineJourneys: VehicleJourney[];
  forecastRevision: string;
  routineTraces: RoutineDecisionTrace[];
  proposals: ConsolidationProposal[];
  baselineViolations: ScheduleViolation[];
  potential: PlanProjection;
  confirmed: PlanProjection;
  matchingTruncated: boolean;
  staleDecisionCount: number;
  blocked: boolean;
}

function project(
  households: readonly HouseholdProfile[],
  originals: ActivityItem[],
  traces: readonly RoutineDecisionTrace[],
  proposals: ConsolidationProposal[],
  mode: 'potential' | 'confirmed',
): PlanProjection {
  const byId = new Map(traces.map((trace) => [trace.activityId, trace]));
  const originalById = new Map(originals.map((activity) => [activity.id, activity]));
  const consolidated = new Map<string, ConsolidationProposal>();
  const violations: ScheduleViolation[] = [];
  for (const proposal of proposals) {
    const carrier = originalById.get(proposal.carrierActivityId);
    for (const item of proposal.includedErrands) {
      const original = originalById.get(item.activityId);
      if (consolidated.has(item.activityId)) violations.push({
        code: 'DUPLICATE_ASSIGNMENT', activityId: item.activityId, householdId: item.householdId,
      });
      if (!original || !carrier || original.householdId !== item.householdId || carrier.householdId !== proposal.carrierHouseholdId ||
        !original.handoffVerified || original.destinationId !== carrier.destinationId ||
        !proposal.includedErrands.some((entry) => entry.activityId === carrier.id)) {
        violations.push({ code: 'HANDOFF_UNVERIFIED', activityId: item.activityId, householdId: item.householdId });
      }
      consolidated.set(item.activityId, proposal);
    }
  }
  const activities = originals.map((original): EffectiveActivity => {
    const trace = byId.get(original.id);
    const proposal = consolidated.get(original.id);
    const absorbed = Boolean(proposal && proposal.carrierActivityId !== original.id);
    const shift = trace?.status === 'rescheduled' && (mode === 'confirmed' ? trace.userDecision === 'accepted' : trace.userDecision !== 'rejected');
    const interval = absorbed ? null : activityInterval(original,
      proposal?.scheduledStartMinute ?? (shift ? trace.proposedStartMinute : original.startMinute),
      proposal ? proposal.scheduledEndMinute - proposal.scheduledStartMinute : original.durationMinutes);
    const baseline = trace?.baselineExposureUgH ?? null;
    const proposed = absorbed ? (baseline === null ? null : 0) :
      proposal ? proposal.carrierExposureUgH : shift ? trace.proposedExposureUgH : baseline;
    const carrier = proposal && originalById.get(proposal.carrierActivityId);
    return {
      original, interval, fulfilledByActivityId: absorbed ? proposal!.carrierActivityId : null,
      baselineExposureUgH: baseline, proposedExposureUgH: proposed,
      effectiveJourneyId: journeyIdentity(carrier || original),
      revision: proposal?.revision ?? (shift ? trace.revision ?? null : null),
    };
  });
  const burdens = new Map(households.map((household): [string, ParticipantBurden] => [household.id, {
    householdId: household.id, householdLabel: household.anonymousLabel, role: 'beneficiary',
    additionalTimeMinutes: 0, additionalExposureUgH: 0, extraErrandsCount: 0, totalLoadUnits: 0,
    carryingCapacityUnits: household.communityPrefs.carryingCapacityUnits, withinLimits: true,
  }]));
  for (const proposal of proposals) {
    for (const entry of proposal.fairness.participantBurdens) {
      const total = burdens.get(entry.householdId);
      if (!total) continue;
      if (entry.role === 'carrier') total.role = 'carrier';
      total.additionalTimeMinutes += entry.additionalTimeMinutes;
      total.additionalExposureUgH = total.additionalExposureUgH === null || entry.additionalExposureUgH === null
        ? null : round2(total.additionalExposureUgH + entry.additionalExposureUgH);
      total.extraErrandsCount += entry.extraErrandsCount;
      total.totalLoadUnits += entry.totalLoadUnits;
      total.withinLimits &&= entry.withinLimits;
    }
  }
  for (const household of households) {
    const total = burdens.get(household.id)!;
    total.withinLimits &&= total.additionalTimeMinutes <= household.communityPrefs.maxAdditionalTimeMinutes &&
      total.additionalExposureUgH !== null && total.additionalExposureUgH <= household.communityPrefs.maxAdditionalExposureUgH;
    if (!total.withinLimits) {
      violations.push({ code: 'DAILY_BURDEN_EXCEEDED', activityId: household.id, householdId: household.id });
    }
  }
  return {
    activities,
    journeys: collectVehicleJourneys(activities.filter(({ interval }) => interval).map(({ original }) => original)),
    participantBurdens: [...burdens.values()],
    proposals,
    violations: [...violations, ...validateSchedule(originals, activities.flatMap(({ interval }) => interval ? [interval] : []),
      new Set(activities.filter(({ fulfilledByActivityId }) => fulfilledByActivityId).map(({ original }) => original.id)))],
  };
}

export function assembleEffectivePlan(
  households: readonly HouseholdProfile[],
  traces: RoutineDecisionTrace[],
  proposals: ConsolidationProposal[],
  forecastId = '',
  matchingTruncated = false,
): EffectivePlan {
  const originals = households.flatMap((household) => household.activities);
  const baselineViolations = validateSchedule(originals, originals.map((activity) => activityInterval(activity)));
  const violationKey = ({ code, activityId, otherActivityId }: ScheduleViolation) =>
    JSON.stringify([code, ...[activityId, otherActivityId].filter(Boolean).sort()]);
  const existing = new Set(baselineViolations.map(violationKey));
  const active = proposals.filter((proposal) => proposal.status === 'accepted_eligible' && proposal.localConfirmation !== 'declined');
  const confirmedProposals = active.filter((proposal) => proposal.localConfirmation === 'confirmed_locally');
  let potential = project(households, originals, traces, active, 'potential');
  let confirmed = project(households, originals, traces, confirmedProposals, 'confirmed');
  const invalid = (candidate: PlanProjection) => {
    const changed = new Set(candidate.activities.filter(({ interval, original }) =>
      !interval || interval.start !== original.startMinute || interval.end !== original.startMinute + original.durationMinutes,
    ).map(({ original }) => original.id));
    return candidate.violations.some((entry) => !existing.has(violationKey(entry)) ||
      changed.has(entry.activityId) || (entry.otherActivityId && changed.has(entry.otherActivityId)));
  };
  const blocked = invalid(potential) || invalid(confirmed);
  if (blocked) {
    const violations = [...potential.violations, ...confirmed.violations];
    potential = project(households, originals, [], [], 'potential');
    confirmed = project(households, originals, [], [], 'confirmed');
    potential.violations = violations;
    confirmed.violations = violations;
    // Preserve the untreated forecast coverage after withholding the unsafe changes.
    const baseline = project(households, originals,
      traces.map((trace) => ({ ...trace, userDecision: 'rejected' })), [], 'confirmed');
    potential.activities = baseline.activities;
    confirmed.activities = baseline.activities;
  }
  const confirmedClaims = new Set(confirmed.proposals.flatMap((proposal) => proposal.includedErrands.map((errand) => errand.activityId)));
  return {
    originalActivities: originals, baselineJourneys: collectVehicleJourneys(originals), forecastRevision: forecastId,
    baselineViolations, potential, confirmed, matchingTruncated, blocked, staleDecisionCount: 0,
    proposals: proposals.map((proposal) => blocked && proposal.status === 'accepted_eligible' ? {
      ...proposal, status: 'rejected_fairness', localConfirmation: 'unconfirmed', tripsAvoided: 0, kmSaved: null, tailpipeCo2SavedKg: null,
      fairness: { ...proposal.fairness, passed: false, violations: [...proposal.fairness.violations, {
        householdId: proposal.carrierHouseholdId, code: 'SCHEDULE_CONFLICT', message: 'The complete effective day failed schedule or burden validation.',
      }] },
      rationale: 'The complete effective day failed validation. This journey cannot be confirmed.',
    } : proposal),
    routineTraces: traces.map((trace) => ({
      ...trace,
      confirmationBlocked: blocked || confirmedClaims.has(trace.activityId),
    })),
  };
}

export function buildEffectivePlan(
  households: readonly HouseholdProfile[],
  hourly: readonly HourlyForecastPoint[],
  routineDecisions: Readonly<Record<string, UserDecisionState>> = {},
  proposalConfirmations: Readonly<Record<string, ProposalConfirmationState>> = {},
  forecastIdentity = '',
  minimumStart = 0,
): EffectivePlan {
  const forecastId = forecastRevision(hourly, forecastIdentity);
  const traces = households.flatMap((household) => optimiseHouseholdRoutine(household, hourly, routineDecisions, forecastId, minimumStart));
  const activityById = new Map(households.flatMap((household) => household.activities.map((activity) => [activity.id, activity] as const)));
  const potentialShifts = traces.filter((trace) => trace.status === 'rescheduled' && trace.userDecision !== 'rejected');
  const matching = generateCommunityProposals(households, hourly, proposalConfirmations, {
    forecastId,
    minimumStart,
    householdAlternatives: true,
    protectedActivityIds: new Set(potentialShifts.filter((trace) => trace.userDecision === 'accepted').map((trace) => trace.activityId)),
    routineReservations: potentialShifts.flatMap((trace) => {
      const activity = activityById.get(trace.activityId);
      return activity ? [activityInterval(activity, trace.proposedStartMinute)] : [];
    }),
  });
  const plan = assembleEffectivePlan(households, traces, matching.proposals, forecastId, matching.boundsApplied.truncated);
  const currentRoutines = new Set(plan.routineTraces.filter((trace) => !trace.confirmationBlocked).map((trace) => trace.revision));
  const currentJourneys = new Set(plan.potential.proposals.map((proposal) => proposal.revision));
  plan.staleDecisionCount =
    Object.entries(routineDecisions).filter(([revision, state]) => state === 'accepted' && !currentRoutines.has(revision)).length +
    Object.entries(proposalConfirmations).filter(([revision, state]) => state === 'confirmed_locally' && !currentJourneys.has(revision)).length;
  return plan;
}
