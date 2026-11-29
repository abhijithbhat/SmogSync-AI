import test from 'node:test';
import assert from 'node:assert/strict';
import type { ActivityItem, HouseholdProfile } from '../../shared/schemas/domain';
import { DEMO_SCENARIOS } from '../../src/data/fixtures/shantiDemo';
import { buildEffectivePlan, assembleEffectivePlan } from '../../src/domain/plan/effectivePlan';
import { activityInterval, overlaps } from '../../src/domain/plan/schedule';
import { optimiseHouseholdRoutine } from '../../src/domain/scheduling/routineShift';
import { buildImpactLedger } from '../../src/domain/impact/impactLedger';

const template = DEMO_SCENARIOS[0].households[0];
const flat = DEMO_SCENARIOS[0].forecast.hourly.map((point) => ({ ...point, pm25: 100 }));
const lowAtTen = flat.map((point) => ({ ...point, pm25: point.hourOfDay === 10 ? 20 : 100 }));
function household(id: string, activities: ActivityItem[], time = 30): HouseholdProfile {
  return { ...template, id, anonymousLabel: id, activities, communityPrefs: {
    voluntaryParticipation: true, adultManagedConfirmed: true, maxAdditionalExposureUgH: 500,
    maxAdditionalTimeMinutes: time, carryingCapacityUnits: 15,
  } };
}
function activity(id: string, householdId: string, startMinute: number, overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    ...template.activities[2], id, householdId, title: id, startMinute, durationMinutes: 30,
    windowStartMinute: 540, windowEndMinute: 660, travelBufferMinutes: 0,
    destinationId: 'market', destinationLabel: 'Market', roundTripKm: 5, loadUnits: 1,
    handoffVerified: true, ...overrides,
  };
}

test('retained indoor, missing-data and rejected baselines reserve their travel intervals', () => {
  const earlier = activity('earlier', 'A', 540, { travelBufferMinutes: 10 });
  const indoor = activity('later', 'A', 620, { environment: 'indoor' });
  assert.equal(optimiseHouseholdRoutine(household('A', [earlier, indoor]), lowAtTen)[0].proposedStartMinute, 540);

  const lowerAtEleven = lowAtTen.map((point) => point.hourOfDay === 11 ? { ...point, pm25: 5 } : point);
  const rejecting = household('A', [earlier, activity('later', 'A', 620, { windowStartMinute: 620, windowEndMinute: 720 })]);
  const initial = optimiseHouseholdRoutine(rejecting, lowerAtEleven);
  const laterRevision = initial[1].revision;
  assert.ok(laterRevision);
  const rejected = optimiseHouseholdRoutine(rejecting, lowerAtEleven, { [laterRevision]: 'rejected' });
  assert.equal(rejected[0].proposedStartMinute, 540);
  assert.equal(rejected[1].userDecision, 'rejected');

  const sparse = lowAtTen.map((point) => point.hourOfDay === 11 ? { ...point, pm25: null } : point);
  const missing = optimiseHouseholdRoutine(household('A', [
    { ...earlier, windowStartMinute: 625 }, activity('later', 'A', 645, { windowEndMinute: 720 }),
  ]), sparse);
  assert.equal(missing[0].proposedStartMinute, 540);
  assert.equal(missing[1].status, 'kept_insufficient_data');

  const touching = { ...indoor, startMinute: 640 };
  const result = optimiseHouseholdRoutine(household('A', [earlier, touching]), lowAtTen);
  assert.equal(result[0].proposedStartMinute, 600);
  assert.equal(overlaps(activityInterval(earlier, 600), activityInterval(touching)), false);
});

test('partial acceptance preserves all other original tasks and survives reload with identical revision', () => {
  const entries = [activity('a', 'A', 540), activity('b', 'A', 720, { windowStartMinute: 660, windowEndMinute: 780 })];
  const relevant = lowAtTen.map((point) => point.hourOfDay === 11 ? { ...point, pm25: 15 } : point);
  const hh = household('A', entries);
  const starting = buildEffectivePlan([hh], relevant);
  const change = starting.routineTraces.find(({ activityId }) => activityId === 'a')!;
  assert.ok(change.revision);
  assert.deepEqual(starting.potential.activities.map(({ interval }) => interval?.start), [600, 690]);
  const accepted = buildEffectivePlan([structuredClone(hh)], relevant, { [change.revision]: 'accepted' });
  assert.deepEqual(accepted.confirmed.activities.map(({ interval }) => interval?.start), [600, 720]);
  assert.equal(accepted.confirmed.violations.length, 0);
  const changed = buildEffectivePlan([hh], flat, { [change.revision]: 'accepted' });
  assert.equal(changed.confirmed.activities[0].interval?.start, 540);
});

test('community plans choose a feasible second slot and reserve carrier time across venues', () => {
  const carrierMarket = activity('a1', 'A', 540, { roundTripKm: 1 });
  const carrierPharmacy = activity('a2', 'A', 720, { destinationId: 'pharmacy', windowEndMinute: 800, roundTripKm: 1 });
  const market = household('B', [activity('b1', 'B', 540, { roundTripKm: 8 })], 0);
  const pharmacy = household('C', [activity('c1', 'C', 720, { destinationId: 'pharmacy', windowEndMinute: 800, roundTripKm: 9 })], 0);
  const constrained = buildEffectivePlan([household('A', [carrierMarket, carrierPharmacy], 10), market, pharmacy], lowAtTen);
  assert.equal(constrained.potential.proposals.length, 1);
  assert.equal(constrained.potential.participantBurdens.find(({ householdId }) => householdId === 'A')?.additionalTimeMinutes, 8);
  const feasible = buildEffectivePlan([household('A', [carrierMarket, carrierPharmacy], 20), market, pharmacy], lowAtTen);
  assert.equal(feasible.potential.proposals.length, 2);
  const [first, second] = feasible.potential.proposals.slice().sort((a, b) => a.scheduledStartMinute - b.scheduledStartMinute);
  assert.ok(first.scheduledEndMinute <= second.scheduledStartMinute);
  assert.equal(feasible.potential.violations.length, 0);
  const busy = activity('busy', 'A', 600, { isFixed: true, durationMinutes: 20, errandCompatible: false, environment: 'indoor' });
  const next = buildEffectivePlan([household('A', [carrierMarket, busy]), market], lowAtTen);
  assert.equal(next.potential.proposals.length, 1);
  const slot = next.potential.proposals[0];
  assert.ok(slot.scheduledEndMinute <= 600 || slot.scheduledStartMinute >= 620);
});

test('a changed distance removes community confirmation and a decline leaves unrelated work eligible', () => {
  const h1 = household('A', [activity('a1', 'A', 600, { roundTripKm: 1 })]);
  const h2 = household('B', [activity('b1', 'B', 600, { roundTripKm: 8 })], 0);
  const first = buildEffectivePlan([h1, h2], flat).potential.proposals[0];
  assert.ok(first);
  const confirmed = buildEffectivePlan(structuredClone([h1, h2]), flat, {}, { [first.revision]: 'confirmed_locally' });
  assert.equal(buildImpactLedger(confirmed).confirmed.distanceDifferenceKm, 8);
  const revised = buildEffectivePlan([h1, { ...h2, activities: [{ ...h2.activities[0], roundTripKm: 9 }] }], flat, {}, { [first.revision]: 'confirmed_locally' });
  assert.equal(buildImpactLedger(revised).confirmed.distanceDifferenceKm, 0);
  const declined = buildEffectivePlan([h1, h2], flat, {}, { [first.revision]: 'declined' });
  assert.equal(buildImpactLedger(declined).potential.distanceDifferenceKm, 0);
});

test('mixed-mode impact counts one physical vehicle and includes twelve outdoor handling minutes', () => {
  const a = household('A', [activity('a1', 'A', 600, { roundTripKm: 1 })]);
  const b = household('B', [activity('b1', 'B', 600, { roundTripKm: 8 })], 0);
  const c = household('C', [activity('c1', 'C', 600, { transportMode: 'walk', roundTripKm: 3 })], 0);
  const plan = buildEffectivePlan([a, b, c], flat);
  const impact = buildImpactLedger(plan);
  assert.equal(plan.potential.proposals[0].tripsAvoided, 1);
  assert.equal(impact.potential.tripsAvoided, 1);
  assert.equal(impact.potential.baselineExposureUgH, 150);
  assert.equal(impact.potential.proposedExposureUgH, 70);
  assert.equal(impact.confirmed.proposedExposureUgH, 150);
});

test('shared physical journeys count once and unknown fixed or beneficiary exposure suppresses totals', () => {
  const first = activity('a1', 'A', 540, { journeyId: 'car-1' });
  const second = activity('a2', 'A', 600, { journeyId: 'car-1', isFixed: true });
  const sparse = flat.map((point) => point.dayOffset === 0 && point.hourOfDay === 10 ? { ...point, pm25: null } : point);
  const plan = buildEffectivePlan([household('A', [first, second])], sparse);
  const impact = buildImpactLedger(plan);
  assert.equal(impact.potential.baselineVehicleTrips, 1);
  assert.equal(impact.potential.baselineVehicleKm, 5);
  assert.equal(impact.potential.proposedExposureUgH, null);
  assert.equal(impact.missingForecastActivitiesCount, 1);

  const carrier = household('J', [activity('j1', 'J', 540, { windowEndMinute: 590 })]);
  const beneficiary = household('K', [activity('k1', 'K', 600, { windowEndMinute: 590 })], 0);
  const withBeneficiary = buildEffectivePlan([carrier, beneficiary], sparse);
  assert.equal(withBeneficiary.potential.proposals.length, 1);
  assert.equal(buildImpactLedger(withBeneficiary).potential.proposedExposureUgH, null);
});

test('independent final validator withholds overlapping or modified fixed revisions', () => {
  const sample = DEMO_SCENARIOS[0];
  const plan = buildEffectivePlan(sample.households, sample.forecast.hourly);
  const original = plan.potential.proposals[0];
  const fixed = plan.originalActivities.find(({ isFixed, householdId }) => isFixed && householdId === original.carrierHouseholdId)!;
  const tampered = { ...original, carrierActivityId: fixed.id,
    includedErrands: [{ ...original.includedErrands[0], activityId: fixed.id }, ...original.includedErrands.slice(1)] };
  const invalid = assembleEffectivePlan(sample.households, plan.routineTraces, [tampered]);
  assert.equal(invalid.blocked, true);
  assert.equal(buildImpactLedger(invalid).potential.tripsAvoided, 0);
  assert.ok(invalid.potential.violations.some(({ code }) => code === 'FIXED_MOVED'));
});

test('household may combine an optional vehicle errand independently of community participation', () => {
  const carrier = activity('carrier', 'A', 600, { roundTripKm: 3 });
  const optional = activity('optional', 'A', 660, {
    windowEndMinute: 720, roundTripKm: 6, isEssential: false,
  });
  const person = household('A', [carrier, optional]);
  person.communityPrefs.voluntaryParticipation = false;
  person.communityPrefs.adultManagedConfirmed = false;
  const plan = buildEffectivePlan([person], flat);
  const alternative = plan.potential.proposals[0];
  assert.equal(alternative.scope, 'household');
  assert.equal(alternative.carrierActivityId, 'carrier');
  assert.equal(alternative.scheduledStartMinute, 600);
  assert.equal(alternative.scheduledEndMinute, 638);
  assert.equal(alternative.kmSaved, 6);
  assert.equal(alternative.tripsAvoided, 1);
  assert.equal(alternative.tailpipeCo2SavedKg, 0.95);
  const confirmed = buildEffectivePlan([person], flat, {}, { [alternative.revision]: 'confirmed_locally' });
  assert.equal(buildImpactLedger(confirmed).confirmed.distanceDifferenceKm, 6);
  assert.equal(confirmed.confirmed.activities.find(({ original }) => original.id === 'optional')?.fulfilledByActivityId, 'carrier');
  const unverified = buildEffectivePlan([{ ...person, activities: [carrier, { ...optional, handoffVerified: false }] }], flat);
  assert.equal(unverified.potential.proposals.length, 0);
});

test('saved snapshot replay applies the original planning clock and methodology to the matching forecast revision', async () => {
  const { replaySavedPlan } = await import('../../src/domain/plan/replay');
  const { PLAN_METHODOLOGY } = await import('../../src/domain/plan/revision');
  const { getEnvironmentalContext } = await import('../../src/domain/exposure/environment');
  const { coordinateKey } = await import('../../shared/forecastTime');
  const sample = DEMO_SCENARIOS[0];
  const environmental = getEnvironmentalContext(sample.forecast, 0);
  const computed = buildEffectivePlan(sample.households, environmental.planning, {}, {},
    JSON.stringify([coordinateKey(sample.forecast.location), environmental.planningDate]), environmental.minimumStart);
  const record = {
    id: 'save', name: 'Shanti recording', createdAt: '2026-11-29T10:00:00Z', scenarioLabel: 'Synthetic',
    city: 'Delhi', households: sample.households, routineDecisions: {}, proposalConfirmations: {},
    methodology: PLAN_METHODOLOGY, plannedAt: 0, forecast: sample.forecast, forecastRevision: computed.forecastRevision,
  };
  assert.equal(replaySavedPlan(record)?.potential.distanceDifferenceKm, 12.8);
  assert.equal(replaySavedPlan({ ...record, methodology: 'future' }), null);
  assert.equal(replaySavedPlan({ ...record, forecastRevision: 'other-forecast' }), null);
});

test('aggregate outdoor handling exposure rejects a second bundle even when both individually fit', () => {
  const x = activity('a1', 'A', 540, { roundTripKm: 1, windowEndMinute: 600 });
  const y = activity('a2', 'A', 720, { destinationId: 'three', roundTripKm: 1, windowStartMinute: 710, windowEndMinute: 800 });
  const a = household('A', [x, y]);
  a.communityPrefs.maxAdditionalExposureUgH = 15;
  const b = household('B', [activity('b1', 'B', 540, { windowEndMinute: 600 })], 0);
  const c = household('C', [activity('c1', 'C', 720, { destinationId: 'three', windowStartMinute: 710, windowEndMinute: 800 })], 0);
  const plan = buildEffectivePlan([a, b, c], flat);
  assert.equal(plan.potential.proposals.length, 1);
  assert.equal(plan.potential.participantBurdens.find(({ householdId }) => householdId === 'A')?.additionalExposureUgH, 10);
  assert.ok(plan.proposals.some((proposal) =>
    proposal.fairness.violations.some(({ code, actualValue }) => code === 'EXPOSURE_LIMIT_EXCEEDED' && actualValue === 20)));
});

test('a fixed carrier cannot be moved or extended and a fixed beneficiary cannot be absorbed', () => {
  const carrier = activity('a1', 'A', 540, { isFixed: true, roundTripKm: 1 });
  const flexible = activity('b1', 'B', 540, { roundTripKm: 8 });
  const originals = [household('A', [carrier]), household('B', [flexible])];
  const plan = buildEffectivePlan(originals, lowAtTen);
  assert.equal(plan.potential.proposals.length, 0);
  assert.ok(plan.proposals.some((proposal) => proposal.fairness.violations.some(({ code }) => code === 'FIXED_COMMITMENT_CONFLICT')));
  const reversed = buildEffectivePlan([household('A', [{ ...carrier, isFixed: false }]),
    household('B', [{ ...flexible, isFixed: true }], 0)], lowAtTen);
  assert.equal(reversed.potential.proposals.length, 0);
  assert.equal(reversed.potential.activities[1].interval?.start, 540);
});

test('proposal and ledger distance reconcile when unrelated journeys contribute fractional kilometres', () => {
  const carrier = household('A', [activity('a1', 'A', 600, { roundTripKm: 1.001 })]);
  const peer = household('B', [activity('b1', 'B', 600, { roundTripKm: 1.006 })], 0);
  const unrelated = household('C', [activity('c1', 'C', 600, { roundTripKm: 0.005, errandCompatible: false })]);
  const households = [carrier, peer, unrelated];
  const candidate = buildEffectivePlan(households, flat).potential.proposals[0];
  assert.equal(candidate.kmSaved, 1.01);
  const confirmed = buildEffectivePlan(households, flat, {}, { [candidate.revision]: 'confirmed_locally' });
  const { potential, confirmed: recorded } = buildImpactLedger(confirmed);
  assert.equal(potential.baselineVehicleKm, 2.02);
  assert.equal(recorded.proposedVehicleKm, 1.01);
  assert.equal(potential.distanceDifferenceKm, 1.01);
  assert.equal(recorded.distanceDifferenceKm, 1.01);
});
