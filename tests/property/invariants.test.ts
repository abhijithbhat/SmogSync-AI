import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import type {
  ActivityItem,
  HouseholdProfile,
  HourlyForecastPoint,
  TransportMode,
} from '../../shared/schemas/domain';
import { calculateExposureProxy } from '../../src/domain/exposure/exposureProxy';
import { optimiseHouseholdRoutine } from '../../src/domain/scheduling/routineShift';
import { generateCommunityProposals } from '../../src/domain/matching/communitySync';
import { evaluateFairAir } from '../../src/domain/fairness/fairAir';
import { buildImpactLedger } from '../../src/domain/impact/impactLedger';

const transportModeArb = fc.constantFrom<TransportMode>(
  'petrol_car',
  'cng_car',
  'two_wheeler',
  'electric_vehicle',
  'walk',
);

const hourlyArb = fc
  .array(fc.option(fc.integer({ min: 15, max: 450 }), { nil: null }), {
    minLength: 48,
    maxLength: 48,
  })
  .map((vals): HourlyForecastPoint[] =>
    vals.map((pm25, i) => ({
      timestamp: `2026-11-${i < 24 ? '29' : '30'}T${String(i % 24).padStart(2, '0')}:00`,
      hourOfDay: i % 24,
      dayOffset: i < 24 ? 0 : 1,
      pm25,
      pm10: pm25 === null ? null : Math.round(pm25 * 1.4),
      usAqi: pm25 === null ? null : Math.min(500, Math.round(pm25 * 1.5)),
    })),
  );

const positiveHourlyArb = fc
  .array(fc.integer({ min: 20, max: 420 }), { minLength: 48, maxLength: 48 })
  .map((vals): HourlyForecastPoint[] =>
    vals.map((pm25, i) => ({
      timestamp: `2026-11-${i < 24 ? '29' : '30'}T${String(i % 24).padStart(2, '0')}:00`,
      hourOfDay: i % 24,
      dayOffset: i < 24 ? 0 : 1,
      pm25,
      pm10: Math.round(pm25 * 1.4),
      usAqi: Math.min(500, Math.round(pm25 * 1.5)),
    })),
  );

function makeCommunityArb() {
  return fc
    .array(
      fc.record({
        voluntaryParticipation: fc.boolean(),
        adultManagedConfirmed: fc.boolean(),
        maxAdditionalTimeMinutes: fc.integer({ min: 0, max: 45 }),
        maxAdditionalExposureUgH: fc.integer({ min: 0, max: 120 }),
        carryingCapacityUnits: fc.integer({ min: 1, max: 10 }),
        transportMode: transportModeArb,
        roundTripKm: fc.option(fc.double({ min: 0, max: 25, noNaN: true }).map((v) => Math.round(v * 10) / 10), {
          nil: null,
        }),
        loadUnits: fc.integer({ min: 1, max: 4 }),
        isFixed: fc.boolean(),
        startHour: fc.integer({ min: 8, max: 18 }),
        destIdx: fc.integer({ min: 1, max: 2 }),
      }),
      { minLength: 2, maxLength: 6 },
    )
    .map((specs): HouseholdProfile[] =>
      specs.map((s, idx) => {
        const hhId = `HH-P${idx + 1}`;
        const act: ActivityItem = {
          id: `act-${hhId}-1`,
          householdId: hhId,
          title: `Errand ${idx + 1}`,
          category: 'grocery',
          environment: 'outdoor',
          isFixed: s.isFixed,
          isEssential: true,
          startMinute: s.startHour * 60,
          durationMinutes: 30,
          windowStartMinute: 8 * 60,
          windowEndMinute: 20 * 60,
          travelBufferMinutes: 5,
          transportMode: s.transportMode,
          roundTripKm: s.roundTripKm,
          destinationId: `dest-${s.destIdx}`,
          destinationLabel: `Market ${s.destIdx}`,
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: s.loadUnits,
          isExertionOutdoor: false,
        };
        return {
          id: hhId,
          anonymousLabel: `Household ${idx + 1}`,
          city: 'New Delhi',
          memberCount: 3,
          priorities: ['Lower exposure'],
          budgetCategory: 'zero_budget',
          equipment: {
            hasHepaPurifier: false,
            hasKitchenExhaust: true,
            hasCrossVentilation: true,
            hasN95Masks: true,
            hasDampMop: true,
            usesIncenseOrDhoop: false,
            cookingFuel: 'lpg_png',
          },
          communityPrefs: {
            voluntaryParticipation: s.voluntaryParticipation,
            adultManagedConfirmed: s.adultManagedConfirmed,
            maxAdditionalTimeMinutes: s.maxAdditionalTimeMinutes,
            maxAdditionalExposureUgH: s.maxAdditionalExposureUgH,
            carryingCapacityUnits: s.carryingCapacityUnits,
          },
          activities: [act],
        };
      }),
    );
}

test('PROPERTY 1-5 & 8: Accepted community plans satisfy FairAir, save positive km, never lose/duplicate errands, preserve fixed commitments, stay deterministic, and reconcile ImpactLedger', () => {
  fc.assert(
    fc.property(makeCommunityArb(), positiveHourlyArb, (households, hourly) => {
      // Determinism: running twice produces identical JSON output
      const run1 = generateCommunityProposals(households, hourly, {});
      const run2 = generateCommunityProposals(households, hourly, {});
      assert.deepEqual(run1, run2);

      const seenAcceptedActivities = new Set<string>();
      for (const prop of run1.proposals) {
        if (prop.status === 'accepted_eligible') {
          // Hard constraints passed
          assert.equal(prop.fairness.passed, true);
          assert.equal(prop.fairness.violations.length, 0);
          // Positive distance savings strictly enforced
          assert.ok(prop.kmSaved !== null && prop.kmSaved > 0);
          assert.ok(prop.tripsAvoided >= 1);
          // No duplicate errand assignments
          for (const err of prop.includedErrands) {
            assert.equal(seenAcceptedActivities.has(err.activityId), false);
            seenAcceptedActivities.add(err.activityId);
          }
        }
      }

      // Fixed commitments remain unchanged in RoutineShift
      const allTraces = households.flatMap((hh) => optimiseHouseholdRoutine(hh, hourly, {}));
      for (const hh of households) {
        for (const act of hh.activities) {
          const trace = allTraces.find((t) => t.activityId === act.id);
          assert.ok(trace);
          if (act.isFixed) {
            assert.equal(trace.proposedStartMinute, act.startMinute);
            assert.equal(trace.status, 'kept_fixed');
          }
        }
      }

      // ImpactLedger reconciliation: proposedVehicleTrips + tripsAvoided === baselineVehicleTrips
      const ledger = buildImpactLedger(households, allTraces, run1.proposals);
      assert.equal(
        ledger.potential.proposedVehicleTrips + ledger.potential.tripsAvoided,
        ledger.potential.baselineVehicleTrips,
      );
      assert.ok(ledger.potential.distanceDifferenceKm >= 0);
    }),
    { numRuns: 75 },
  );
});

test('PROPERTY 6: Unknown/null PM2.5 hours are never silently replaced with zero', () => {
  fc.assert(
    fc.property(
      hourlyArb,
      fc.integer({ min: 0, max: 22 * 60 }),
      fc.integer({ min: 15, max: 120 }),
      (hourly, startMin, duration) => {
        const firstHour = Math.floor(startMin / 60);
        const lastHour = Math.floor((startMin + duration - 1) / 60);
        let hasNull = false;
        for (let h = firstHour; h <= lastHour; h++) {
          if (!hourly[h] || hourly[h].pm25 === null) hasNull = true;
        }
        const res = calculateExposureProxy(startMin, duration, hourly);
        if (hasNull) {
          assert.equal(res.valid, false);
          assert.equal(res.exposureUgH, null);
        } else {
          assert.equal(res.valid, true);
          assert.ok(res.exposureUgH !== null && res.exposureUgH >= 0);
        }
      },
    ),
    { numRuns: 100 },
  );
});

test('PROPERTY 7: Fairness violations can NEVER be overridden by huge distance/emission savings', () => {
  fc.assert(
    fc.property(
      fc.double({ min: 20, max: 180, noNaN: true }).map((v) => Math.round(v * 10) / 10),
      positiveHourlyArb,
      (hugeKm, hourly) => {
        const hh1: HouseholdProfile = {
          id: 'HH-1',
          anonymousLabel: 'Carrier',
          city: 'Delhi',
          memberCount: 2,
          priorities: [],
          budgetCategory: 'zero_budget',
          equipment: {
            hasHepaPurifier: false,
            hasKitchenExhaust: true,
            hasCrossVentilation: true,
            hasN95Masks: true,
            hasDampMop: true,
            usesIncenseOrDhoop: false,
            cookingFuel: 'lpg_png',
          },
          communityPrefs: {
            voluntaryParticipation: false, // Hard consent violation!
            adultManagedConfirmed: true,
            maxAdditionalTimeMinutes: 60,
            maxAdditionalExposureUgH: 200,
            carryingCapacityUnits: 10,
          },
          activities: [
            {
              id: 'a1',
              householdId: 'HH-1',
              title: 'Market Run 1',
              category: 'grocery',
              environment: 'outdoor',
              isFixed: false,
              isEssential: true,
              startMinute: 14 * 60,
              durationMinutes: 30,
              windowStartMinute: 12 * 60,
              windowEndMinute: 18 * 60,
              travelBufferMinutes: 5,
              transportMode: 'petrol_car',
              roundTripKm: hugeKm,
              destinationId: 'dest-big',
              destinationLabel: 'Big Market',
              errandCompatible: true,
              loadUnits: 2,
              isExertionOutdoor: false,
            },
          ],
        };
        const hh2: HouseholdProfile = {
          ...hh1,
          id: 'HH-2',
          anonymousLabel: 'Peer',
          communityPrefs: { ...hh1.communityPrefs, voluntaryParticipation: true },
          activities: [
            {
              ...hh1.activities[0],
              id: 'a2',
              householdId: 'HH-2',
              title: 'Market Run 2',
            },
          ],
        };
        const res = evaluateFairAir({
          carrierHousehold: hh1,
          carrierActivity: hh1.activities[0],
          includedActivities: [hh1.activities[0], hh2.activities[0]],
          householdsById: new Map([
            ['HH-1', hh1],
            ['HH-2', hh2],
          ]),
          scheduledStartMinute: 14 * 60,
          hourly,
        });
        assert.equal(res.passed, false);
        assert.ok(res.violations.some((v) => v.code === 'CONSENT_REQUIRED'));
      },
    ),
    { numRuns: 40 },
  );
});
