import {
  MAX_HOUSEHOLDS, MAX_TOTAL_ACTIVITIES,
  type ActivityItem, type ConsolidationProposal, type FairAirResult,
  type HouseholdProfile, type HourlyForecastPoint, type ProposalConfirmationState,
} from '../../../shared/schemas/domain';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { calculateExposureProxy, formatMinuteOfDay, round2 } from '../exposure/exposureProxy';
import { evaluateFairAir, EXTRA_ERRAND_HANDLING_MINUTES, EXTRA_ERRAND_OUTDOOR_MINUTES } from '../fairness/fairAir';
import { collectVehicleJourneys, consolidationDistance, journeyIdentity } from '../plan/journeys';
import { activityRevisionInput, forecastRevision, planRevision } from '../plan/revision';
import { activityInterval, overlaps, type ScheduleInterval } from '../plan/schedule';

export interface CommunitySyncOutput {
  proposals: ConsolidationProposal[];
  boundsApplied: { householdsEvaluated: number; errandsEvaluated: number; truncated: boolean };
}

interface MatchingOptions {
  forecastId?: string;
  minimumStart?: number;
  routineReservations?: readonly ScheduleInterval[];
  protectedActivityIds?: ReadonlySet<string>;
  householdAlternatives?: boolean;
}

export function generateCommunityProposals(
  households: readonly HouseholdProfile[],
  hourly: readonly HourlyForecastPoint[],
  confirmations: Readonly<Record<string, ProposalConfirmationState>> = {},
  options: MatchingOptions = {},
): CommunitySyncOutput {
  const boundedHouseholds = households.slice(0, MAX_HOUSEHOLDS);
  const byId = new Map(boundedHouseholds.map((household) => [household.id, household]));
  const activities = boundedHouseholds.flatMap((household) => household.activities);
  const forecastId = options.forecastId ?? forecastRevision(hourly);
  const constraints = new Map(boundedHouseholds.map((household) => [household.id,
    planRevision([household.communityPrefs, household.activities.map(activityRevisionInput)]),
  ]));
  const baselineJourneys = collectVehicleJourneys(activities);
  const journeysById = new Map(baselineJourneys.map((journey) => [journey.id, journey]));
  const sharedJourneys = new Set(baselineJourneys.filter((journey) => journey.activityIds.length > 1).map((journey) => journey.id));
  const eligibleErrands = activities.filter((activity) => byId.has(activity.householdId) &&
    activity.startMinute >= (options.minimumStart ?? 0) &&
    activity.errandCompatible && activity.destinationId && !options.protectedActivityIds?.has(activity.id) &&
    !sharedJourneys.has(journeyIdentity(activity)));
  const errands = eligibleErrands.slice(0, MAX_TOTAL_ACTIVITIES);
  const groups = new Map<string, ActivityItem[]>();
  for (const errand of errands) {
    const group = groups.get(errand.destinationId!) ?? [];
    group.push(errand);
    groups.set(errand.destinationId!, group);
  }
  const reservations = new Map<string, ScheduleInterval[]>();
  const reserve = (interval: ScheduleInterval) => {
    const existing = reservations.get(interval.householdId) ?? [];
    existing.push(interval);
    reservations.set(interval.householdId, existing);
  };
  for (const activity of activities) reserve(activityInterval(activity));
  for (const interval of options.routineReservations ?? []) reserve(interval);
  const candidatesByWindow = new Map<string, { minute: number; exposure: number }[]>();
  const previousBurden = new Map<string, { time: number; exposure: number }>();
  const claimed = new Set<string>();
  const proposals: ConsolidationProposal[] = [];

  for (const [destinationId, group] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const available = group.filter((activity) => !claimed.has(activity.id));
    const permittedCommunitySlots = new Map<string, number | null>();
    const carriers = [...available].sort((a, b) =>
      Number(EMISSION_FACTORS[b.transportMode].countsAsMotorizedVehicleTrip) -
      Number(EMISSION_FACTORS[a.transportMode].countsAsMotorizedVehicleTrip) || a.id.localeCompare(b.id));
    const rankedPeers = [...available].sort((a, b) =>
      Number(EMISSION_FACTORS[b.transportMode].countsAsMotorizedVehicleTrip) * (b.roundTripKm ?? 0) -
      Number(EMISSION_FACTORS[a.transportMode].countsAsMotorizedVehicleTrip) * (a.roundTripKm ?? 0) || a.id.localeCompare(b.id));
    let best: ConsolidationProposal | undefined;
    let rejected: ConsolidationProposal | undefined;
    let declined: ConsolidationProposal | undefined;

    for (const carrier of carriers) {
      const household = byId.get(carrier.householdId)!;
      const remainingTime = household.communityPrefs.maxAdditionalTimeMinutes - (previousBurden.get(household.id)?.time ?? 0);
      for (const scope of (options.householdAlternatives ? ['household', 'community'] : ['community']) as ('household' | 'community')[]) {
        if (scope === 'household' && !EMISSION_FACTORS[carrier.transportMode].countsAsMotorizedVehicleTrip) continue;
        let bundle = [carrier];
        let accepted: ConsolidationProposal | undefined;
        for (const peer of rankedPeers) {
          if (peer.id === carrier.id) continue;
          if (accepted && bundle.length * EXTRA_ERRAND_HANDLING_MINUTES > remainingTime) break;
          if (scope === 'household' ? peer.householdId !== carrier.householdId || peer.isEssential :
            bundle.some((item) => item.householdId === peer.householdId)) continue;
          const proposedBundle = [...bundle, peer];
          const candidate = chooseBundle(carrier, household, proposedBundle, scope);
          if (!candidate) continue;
          if (candidate.localConfirmation === 'declined') {
            declined ??= candidate;
          } else if (candidate.fairness.passed) {
            bundle = proposedBundle;
            accepted = candidate;
          } else {
            rejected ??= candidate;
          }
        }
        if (accepted && (!best || compareAccepted(accepted, best) < 0)) best = accepted;
      }
    }

    if (declined) proposals.push(declined);
    if (best) {
      for (const errand of best.includedErrands) claimed.add(errand.activityId);
      const carrier = available.find((activity) => activity.id === best.carrierActivityId)!;
      reserve(activityInterval(carrier, best.scheduledStartMinute, best.scheduledEndMinute - best.scheduledStartMinute));
      const burden = best.fairness.participantBurdens.find((person) => person.role === 'carrier')!;
      const prior = previousBurden.get(carrier.householdId) ?? { time: 0, exposure: 0 };
      previousBurden.set(carrier.householdId, {
        time: prior.time + burden.additionalTimeMinutes,
        exposure: round2(prior.exposure + (burden.additionalExposureUgH ?? 0)),
      });
      proposals.push(best);
    } else if (rejected) {
      proposals.push(rejected);
    }

    function chooseBundle(carrier: ActivityItem, household: HouseholdProfile, bundle: ActivityItem[], scope: ConsolidationProposal['scope']): ConsolidationProposal | undefined {
      const extra = bundle.length - 1;
      const duration = carrier.durationMinutes + extra * EXTRA_ERRAND_HANDLING_MINUTES;
      const outdoor = carrier.durationMinutes + extra * EXTRA_ERRAND_OUTDOOR_MINUTES;
      const start = Math.max(options.minimumStart ?? 0, ...bundle.map((activity) => activity.windowStartMinute));
      const end = Math.min(...bundle.map((activity) => activity.windowEndMinute)) - duration;
      const affected = [...new Set(bundle.map(journeyIdentity))].flatMap((id) => {
        const journey = journeysById.get(id);
        return journey ? [journey] : [];
      });
      const distance = consolidationDistance(carrier, bundle, affected);
      const includedIds = new Set(bundle.map(({ id }) => id));
      const reserved = (reservations.get(household.id) ?? []).filter((interval) => !includedIds.has(interval.activityId));
      const priorBurden = previousBurden.get(household.id);
      const evaluate = (minute: number) => evaluateFairAir({
        carrierHousehold: household, carrierActivity: carrier, includedActivities: bundle,
        householdsById: byId, scheduledStartMinute: minute, hourly, reserved,
        priorBurden, baselineJourneys: affected, scope, distance,
      });
      const windowKey = JSON.stringify([carrier.id, scope, start, end, outdoor]);
      let candidates = candidatesByWindow.get(windowKey);
      if (!candidates) {
        candidates = [];
        if (scope === 'household') {
          if (carrier.startMinute >= start && carrier.startMinute <= end) {
            candidates.push({ minute: carrier.startMinute, exposure: calculateExposureProxy(carrier.startMinute, outdoor, hourly).exposureUgH ?? Infinity });
          }
        } else {
          for (let minute = start; minute <= end; minute += 15) {
            candidates.push({ minute, exposure: calculateExposureProxy(minute, outdoor, hourly).exposureUgH ?? Infinity });
          }
        }
        candidates.sort((a, b) => a.exposure - b.exposure ||
          Math.abs(a.minute - carrier.startMinute) - Math.abs(b.minute - carrier.startMinute) || a.minute - b.minute);
        // Cache only windows likely to recur and bound memory at the community cap.
        if (candidatesByWindow.size < 1000) candidatesByWindow.set(windowKey, candidates);
      }
      let permitted = scope === 'community' ? permittedCommunitySlots.get(windowKey) : undefined;
      if (permitted === undefined) {
        const baseline = calculateExposureProxy(carrier.startMinute, carrier.durationMinutes, hourly).exposureUgH;
        const budget = household.communityPrefs.maxAdditionalExposureUgH - (priorBurden?.exposure ?? 0);
        permitted = (baseline === null ? undefined : candidates.find(({ minute, exposure }) => {
          if (!Number.isFinite(exposure) || round2(Math.max(0, exposure - baseline)) > round2(budget)) return false;
          const slot = activityInterval(carrier, minute, duration);
          return !reserved.some((interval) => overlaps(slot, interval));
        }))?.minute ?? null;
        // Community participants use different households, so changing the peer
        // leaves the carrier reservations unchanged for this window and duration.
        if (scope === 'community') permittedCommunitySlots.set(windowKey, permitted);
      }
      const bestMinute = permitted ?? candidates[0]?.minute ?? carrier.startMinute;
      const fairness: FairAirResult = evaluate(bestMinute);
      if (!fairness.passed && rejected) return;
      const revision = planRevision([scope, forecastId, carrier.id, bundle.map(activityRevisionInput),
        bundle.map((activity) => constraints.get(activity.householdId)), bestMinute, bestMinute + duration,
        distance, fairness.participantBurdens.map((burden) => [burden.householdId, burden.additionalTimeMinutes, burden.additionalExposureUgH, burden.totalLoadUnits])]);
      const localConfirmation = fairness.passed ? confirmations[revision] ?? 'unconfirmed' : 'unconfirmed';
      return {
        id: `prop-${destinationId}-${carrier.householdId}-${revision.slice(0, 16)}`,
        revision, scope, destinationId, destinationLabel: carrier.destinationLabel || destinationId,
        carrierHouseholdId: household.id, carrierHouseholdLabel: household.anonymousLabel,
        carrierActivityId: carrier.id, carrierTransportMode: carrier.transportMode,
        includedErrands: bundle.map((activity) => ({
          activityId: activity.id, householdId: activity.householdId,
          householdLabel: byId.get(activity.householdId)!.anonymousLabel, title: activity.title,
          originalRoundTripKm: activity.roundTripKm, originalTransportMode: activity.transportMode,
          loadUnits: activity.loadUnits, isEssential: activity.isEssential,
        })),
        scheduledStartMinute: bestMinute, scheduledEndMinute: bestMinute + duration, carrierOutdoorMinutes: outdoor,
        carrierExposureUgH: calculateExposureProxy(bestMinute, outdoor, hourly).exposureUgH,
        baselineTotalKm: distance.baselineKm, proposedTotalKm: distance.proposedKm, kmSaved: distance.kmSaved,
        tripsAvoided: fairness.passed ? distance.tripsAvoided : 0,
        tailpipeCo2SavedKg: fairness.passed ? distance.co2SavedKg : null,
        status: fairness.passed ? 'accepted_eligible' :
          fairness.violations.some(({ code }) => code === 'INSUFFICIENT_DATA') ? 'rejected_insufficient_data' :
          fairness.violations.every(({ code }) => code === 'NO_DISTANCE_SAVING') ? 'rejected_no_savings' : 'rejected_fairness',
        fairness, localConfirmation,
        rationale: fairness.passed
          ? `Use the existing journey at ${formatMinuteOfDay(bestMinute)}–${formatMinuteOfDay(bestMinute + duration)}. The declared bundle avoids ${distance.tripsAvoided} vehicle trip(s) and ${distance.kmSaved} vehicle km. Confirm the shared venue and hand-off before relying on it.`
          : fairness.violations.map(({ message }) => message).join(' '),
      };
    }
  }
  return {
    proposals,
    boundsApplied: {
      householdsEvaluated: boundedHouseholds.length,
      errandsEvaluated: errands.length,
      truncated: households.length > MAX_HOUSEHOLDS || eligibleErrands.length > errands.length,
    },
  };
}

function compareAccepted(a: ConsolidationProposal, b: ConsolidationProposal): number {
  return Number(b.localConfirmation === 'confirmed_locally') - Number(a.localConfirmation === 'confirmed_locally') ||
    (b.kmSaved ?? 0) - (a.kmSaved ?? 0) || b.tripsAvoided - a.tripsAvoided ||
    a.scheduledStartMinute - b.scheduledStartMinute || a.id.localeCompare(b.id);
}
