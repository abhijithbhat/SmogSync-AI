import type { ActivityItem, TransportMode } from '../../../shared/schemas/domain';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { round2 } from '../exposure/exposureProxy';

export interface VehicleJourney {
  id: string;
  householdId: string;
  activityIds: string[];
  transportMode: TransportMode;
  roundTripKm: number | null;
}

export function journeyIdentity(activity: ActivityItem): string {
  return JSON.stringify([activity.householdId, activity.journeyId ? 'shared' : 'activity', activity.journeyId || activity.id]);
}

export function collectVehicleJourneys(activities: readonly ActivityItem[]): VehicleJourney[] {
  const journeys = new Map<string, VehicleJourney>();
  for (const activity of activities) {
    if (!EMISSION_FACTORS[activity.transportMode].countsAsMotorizedVehicleTrip) continue;
    const id = journeyIdentity(activity);
    const existing = journeys.get(id);
    if (existing) {
      if (!existing.activityIds.includes(activity.id)) existing.activityIds.push(activity.id);
      if (existing.roundTripKm !== activity.roundTripKm || existing.transportMode !== activity.transportMode) {
        existing.roundTripKm = null;
      }
    } else {
      journeys.set(id, {
        id, householdId: activity.householdId, activityIds: [activity.id],
        transportMode: activity.transportMode, roundTripKm: activity.roundTripKm,
      });
    }
  }
  return [...journeys.values()];
}

export function journeyTotals(journeys: readonly VehicleJourney[]) {
  let hundredthsOfKm = 0;
  let co2 = 0;
  let known = 0;
  for (const journey of journeys) {
    const factor = EMISSION_FACTORS[journey.transportMode].tailpipeCo2GPerKm;
    if (journey.roundTripKm === null) continue;
    // Sum at the displayed precision for each physical journey so cards and the ledger reconcile.
    hundredthsOfKm += Math.round(journey.roundTripKm * 100);
    if (factor === null) continue;
    co2 += journey.roundTripKm * factor;
    known++;
  }
  return { km: hundredthsOfKm / 100, co2, known };
}

export function consolidationDistance(
  carrier: ActivityItem,
  included: readonly ActivityItem[],
  baselineJourneys: readonly VehicleJourney[],
) {
  const includedIds = new Set(included.map((activity) => activity.id));
  const carrierJourneyId = journeyIdentity(carrier);
  const affected = baselineJourneys.filter((journey) => journey.activityIds.some((id) => includedIds.has(id)));
  const remaining = affected.filter((journey) => journey.id === carrierJourneyId || journey.activityIds.some((id) => !includedIds.has(id)));
  const known = affected.every((journey) => journey.roundTripKm !== null);
  const baseline = journeyTotals(affected);
  const proposed = journeyTotals(remaining);
  return {
    baselineKm: known ? baseline.km : null,
    proposedKm: known ? proposed.km : null,
    kmSaved: known ? round2(baseline.km - proposed.km) : null,
    tripsAvoided: affected.length - remaining.length,
    co2SavedKg: known && baseline.known ? round2((baseline.co2 - proposed.co2) / 1000) : null,
  };
}
