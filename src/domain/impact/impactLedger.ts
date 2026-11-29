import type {
  ConsolidationProposal,
  HouseholdProfile,
  ImpactLedgerReport,
  ImpactMetricsSnapshot,
  ParticipantBurden,
  RoutineDecisionTrace,
} from '../../../shared/schemas/domain';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { round2 } from '../exposure/exposureProxy';

function calculateMetricsSnapshot(
  households: readonly HouseholdProfile[],
  routineTraces: readonly RoutineDecisionTrace[],
  proposals: readonly ConsolidationProposal[],
  mode: 'potential' | 'confirmed',
): ImpactMetricsSnapshot {
  const traceByActivityId = new Map<string, RoutineDecisionTrace>();
  for (const t of routineTraces) {
    traceByActivityId.set(t.activityId, t);
  }

  // Determine which proposals apply in this mode
  const activeProposals = proposals.filter((p) =>
    mode === 'potential'
      ? p.status === 'accepted_eligible'
      : p.status === 'accepted_eligible' && p.localConfirmation === 'confirmed_locally',
  );

  // Errands absorbed by a carrier (so their separate physical trips are avoided)
  const absorbedActivityIds = new Set<string>();
  for (const prop of activeProposals) {
    for (const err of prop.includedErrands) {
      if (err.activityId !== prop.carrierActivityId) {
        absorbedActivityIds.add(err.activityId);
      }
    }
  }

  let baselineVehicleTrips = 0;
  let proposedVehicleTrips = 0;
  let baselineVehicleKm = 0;
  let proposedVehicleKm = 0;

  let baselineCo2Grams = 0;
  let proposedCo2Grams = 0;
  let co2ApplicableTrips = 0;
  let missingCo2FactorTrips = 0;

  let baselineExposureSum = 0;
  let proposedExposureSum = 0;
  let exposureComparableCount = 0;

  for (const hh of households) {
    for (const act of hh.activities) {
      const factorSpec = EMISSION_FACTORS[act.transportMode];
      const isMotorized = factorSpec.countsAsMotorizedVehicleTrip;
      const isAbsorbed = absorbedActivityIds.has(act.id);

      // Vehicle trip & distance accounting (each physical vehicle journey counted strictly once)
      if (isMotorized) {
        baselineVehicleTrips += 1;
        if (!isAbsorbed) {
          proposedVehicleTrips += 1;
        }
        if (act.roundTripKm !== null && Number.isFinite(act.roundTripKm)) {
          baselineVehicleKm += act.roundTripKm;
          if (!isAbsorbed) {
            proposedVehicleKm += act.roundTripKm;
          }
          if (factorSpec.tailpipeCo2GPerKm !== null) {
            co2ApplicableTrips += 1;
            baselineCo2Grams += act.roundTripKm * factorSpec.tailpipeCo2GPerKm;
            if (!isAbsorbed) {
              proposedCo2Grams += act.roundTripKm * factorSpec.tailpipeCo2GPerKm;
            }
          } else {
            missingCo2FactorTrips += 1;
          }
        }
      } else if (act.transportMode === 'public_transit') {
        missingCo2FactorTrips += 1;
      }

      // Outdoor exposure proxy accounting (only when valid forecast data exists)
      const trace = traceByActivityId.get(act.id);
      if (trace && trace.baselineExposureUgH !== null && trace.proposedExposureUgH !== null) {
        exposureComparableCount += 1;
        baselineExposureSum += trace.baselineExposureUgH;

        if (isAbsorbed) {
          // Beneficiary avoids the outdoor errand trip completely -> 0 outdoor exposure for that absorbed errand
          proposedExposureSum += 0;
        } else {
          const applyShift =
            mode === 'potential'
              ? trace.userDecision !== 'rejected'
              : trace.userDecision === 'accepted';
          proposedExposureSum += applyShift
            ? trace.proposedExposureUgH
            : trace.baselineExposureUgH;
        }
      }
    }
  }

  baselineVehicleKm = round2(baselineVehicleKm);
  proposedVehicleKm = round2(proposedVehicleKm);
  const distanceDifferenceKm = round2(baselineVehicleKm - proposedVehicleKm);
  const tripsAvoided = baselineVehicleTrips - proposedVehicleTrips;

  const baselineExposureUgH =
    exposureComparableCount > 0 ? round2(baselineExposureSum) : null;
  const proposedExposureUgH =
    exposureComparableCount > 0 ? round2(proposedExposureSum) : null;
  const exposureDifferenceUgH =
    baselineExposureUgH !== null && proposedExposureUgH !== null
      ? round2(proposedExposureUgH - baselineExposureUgH) // signed: negative = reduction, positive = increase
      : null;

  // Handle zero denominators safely
  const exposurePercentChange =
    baselineExposureUgH !== null &&
    baselineExposureUgH > 0 &&
    exposureDifferenceUgH !== null
      ? round2((exposureDifferenceUgH / baselineExposureUgH) * 100)
      : null;

  const illustrativeCo2SavedKg =
    co2ApplicableTrips > 0
      ? round2((baselineCo2Grams - proposedCo2Grams) / 1000)
      : null;

  const co2CalculationCoverageNote =
    co2ApplicableTrips > 0
      ? `Illustrative tailpipe CO2 estimated for ${co2ApplicableTrips} motorized vehicle trip(s) with declared distances and documented factors.${missingCo2FactorTrips > 0 ? ` ${missingCo2FactorTrips} trip(s) without vehicle-specific factors are excluded rather than invented.` : ''} CO2 is a greenhouse gas and is NOT converted into local PM2.5 or AQI improvement.`
      : 'No motorized trips with declared distances and applicable CO2 emission factors; CO2 estimate omitted.';

  return {
    baselineVehicleTrips,
    proposedVehicleTrips,
    tripsAvoided,
    baselineVehicleKm,
    proposedVehicleKm,
    distanceDifferenceKm,
    baselineExposureUgH,
    proposedExposureUgH,
    exposureDifferenceUgH,
    exposurePercentChange,
    eligibleProposalsCount: proposals.filter((p) => p.status === 'accepted_eligible').length,
    confirmedProposalsCount: proposals.filter(
      (p) => p.status === 'accepted_eligible' && p.localConfirmation === 'confirmed_locally',
    ).length,
    illustrativeCo2SavedKg,
    co2CalculationCoverageNote,
  };
}

/**
 * Single-Source-of-Truth Counterfactual Impact Ledger (Module 7 — ImpactLedger).
 *
 * Explicitly separates:
 * 1. Potential impact (all eligible routine improvements + FairAir-approved proposals)
 * 2. User-confirmed planned impact (only user-accepted shifts + locally confirmed proposals)
 * 3. Unmeasured actual impact (always disclosed as unmeasured real-world outcome)
 */
export function buildImpactLedger(
  households: readonly HouseholdProfile[],
  routineTraces: readonly RoutineDecisionTrace[],
  proposals: readonly ConsolidationProposal[],
): ImpactLedgerReport {
  const potential = calculateMetricsSnapshot(households, routineTraces, proposals, 'potential');
  const confirmed = calculateMetricsSnapshot(households, routineTraces, proposals, 'confirmed');

  // Aggregate per-participant burden across eligible proposals
  const burdenMap = new Map<string, ParticipantBurden>();
  for (const hh of households) {
    burdenMap.set(hh.id, {
      householdId: hh.id,
      householdLabel: hh.anonymousLabel,
      role: 'beneficiary',
      additionalTimeMinutes: 0,
      additionalExposureUgH: 0,
      extraErrandsCount: 0,
      totalLoadUnits: 0,
      carryingCapacityUnits: hh.communityPrefs.carryingCapacityUnits,
      withinLimits: true,
    });
  }

  for (const prop of proposals) {
    if (prop.status !== 'accepted_eligible') continue;
    for (const b of prop.fairness.participantBurdens) {
      const existing = burdenMap.get(b.householdId);
      if (!existing) continue;
      existing.role = b.role === 'carrier' ? 'carrier' : existing.role;
      existing.additionalTimeMinutes += b.additionalTimeMinutes;
      existing.extraErrandsCount += b.extraErrandsCount;
      existing.totalLoadUnits += b.totalLoadUnits;
      existing.withinLimits = existing.withinLimits && b.withinLimits;
      if (existing.additionalExposureUgH !== null && b.additionalExposureUgH !== null) {
        existing.additionalExposureUgH = round2(
          existing.additionalExposureUgH + b.additionalExposureUgH,
        );
      } else {
        existing.additionalExposureUgH = null;
      }
    }
  }

  let missingDistanceErrandsCount = 0;
  for (const hh of households) {
    for (const act of hh.activities) {
      if (EMISSION_FACTORS[act.transportMode].countsAsMotorizedVehicleTrip && act.roundTripKm === null) {
        missingDistanceErrandsCount += 1;
      }
    }
  }

  const missingForecastActivitiesCount = routineTraces.filter(
    (t) => t.status === 'kept_insufficient_data',
  ).length;

  return {
    potential,
    confirmed,
    unmeasuredActualNote:
      'Actual real-world impact is UNMEASURED. All figures above are deterministic counterfactual estimates based on user-declared distances and modelled hourly PM2.5 forecasts — never verified field measurements.',
    participantBurdens: Array.from(burdenMap.values()),
    missingDistanceErrandsCount,
    missingForecastActivitiesCount,
  };
}
