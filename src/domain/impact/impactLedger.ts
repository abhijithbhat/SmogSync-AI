import type {
  ConsolidationProposal, HouseholdProfile, ImpactLedgerReport, ImpactMetricsSnapshot, RoutineDecisionTrace,
} from '../../../shared/schemas/domain';
import { round2 } from '../exposure/exposureProxy';
import { assembleEffectivePlan, type EffectivePlan, type PlanProjection } from '../plan/effectivePlan';
import { journeyTotals } from '../plan/journeys';

function calculateMetrics(plan: EffectivePlan, projection: PlanProjection): ImpactMetricsSnapshot {
  const baseline = journeyTotals(plan.baselineJourneys);
  const proposed = journeyTotals(projection.journeys);
  const outdoor = projection.activities.filter(({ original }) => original.environment === 'outdoor');
  const comparable = outdoor.length > 0 && outdoor.every((activity) =>
    activity.baselineExposureUgH !== null && activity.proposedExposureUgH !== null);
  const before = comparable ? round2(outdoor.reduce((sum, activity) => sum + (activity.baselineExposureUgH ?? 0), 0)) : null;
  const after = comparable ? round2(outdoor.reduce((sum, activity) => sum + (activity.proposedExposureUgH ?? 0), 0)) : null;
  const delta = before === null || after === null ? null : round2(after - before);
  return {
    baselineVehicleTrips: plan.baselineJourneys.length,
    proposedVehicleTrips: projection.journeys.length,
    tripsAvoided: plan.baselineJourneys.length - projection.journeys.length,
    baselineVehicleKm: baseline.km, proposedVehicleKm: proposed.km,
    distanceDifferenceKm: round2(baseline.km - proposed.km),
    baselineExposureUgH: before, proposedExposureUgH: after, exposureDifferenceUgH: delta,
    exposurePercentChange: before !== null && before > 0 && delta !== null ? round2(delta / before * 100) : null,
    eligibleProposalsCount: plan.potential.proposals.length,
    confirmedProposalsCount: plan.confirmed.proposals.length,
    illustrativeCo2SavedKg: baseline.known ? round2((baseline.co2 - proposed.co2) / 1000) : null,
    co2CalculationCoverageNote: `Declared distances and applicable tailpipe CO₂ factors cover ${baseline.known} of ${plan.baselineJourneys.length} baseline private vehicle journeys. Scheduled public transport and non-tailpipe pollution are outside this estimate.`,
  };
}

export function buildImpactLedger(
  planOrHouseholds: EffectivePlan | readonly HouseholdProfile[],
  traces: RoutineDecisionTrace[] = [],
  proposals: ConsolidationProposal[] = [],
): ImpactLedgerReport {
  const plan = 'originalActivities' in planOrHouseholds
    ? planOrHouseholds
    : assembleEffectivePlan(planOrHouseholds, traces, proposals);
  return {
    potential: calculateMetrics(plan, plan.potential),
    confirmed: calculateMetrics(plan, plan.confirmed),
    unmeasuredActualNote: 'Actual impacts are unmeasured. These are planning estimates from declared road journeys and modelled outdoor PM2.5. Exposure totals require comparable forecast coverage for every outdoor activity.',
    participantBurdens: plan.potential.participantBurdens,
    missingDistanceErrandsCount: plan.baselineJourneys.filter((journey) => journey.roundTripKm === null).length,
    missingForecastActivitiesCount: plan.potential.activities.filter((activity) =>
      activity.original.environment === 'outdoor' && (activity.baselineExposureUgH === null || activity.proposedExposureUgH === null)).length,
  };
}
