import { performance } from 'node:perf_hooks';
import { DEMO_SCENARIOS, createShantiDemoHouseholds } from '../../src/data/fixtures/shantiDemo';
import { buildEffectivePlan } from '../../src/domain/plan/effectivePlan';
import { buildImpactLedger } from '../../src/domain/impact/impactLedger';
import type { HouseholdProfile } from '../../shared/schemas/domain';

function buildMaxBoundedCommunity(): HouseholdProfile[] {
  const base = createShantiDemoHouseholds();
  const expanded: HouseholdProfile[] = [];
  for (let i = 0; i < 20; i++) {
    const template = base[i % base.length];
    const hhId = `HH-B${String(i + 1).padStart(2, '0')}`;
    expanded.push({
      ...template,
      id: hhId,
      anonymousLabel: `Household ${hhId}`,
      activities: Array.from({ length: 5 }, (_, aIdx) => ({
        ...template.activities[aIdx % template.activities.length],
        id: `act-${hhId}-${aIdx + 1}`,
        householdId: hhId,
        destinationId: `dest-market-${(aIdx % 4) + 1}`,
        destinationLabel: `Community Market ${(aIdx % 4) + 1}`,
      })),
    });
  }
  return expanded; // 20 households * 5 activities = 100 errands (documented MVP bound)
}

function runBench(label: string, households: HouseholdProfile[], iterations: number) {
  const hourly = DEMO_SCENARIOS[0].forecast.hourly;
  // Warmup
  const plan = buildEffectivePlan(households, hourly);
  buildImpactLedger(plan);

  const timesMs: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    buildImpactLedger(buildEffectivePlan(households, hourly));
    timesMs.push(performance.now() - t0);
  }
  timesMs.sort((a, b) => a - b);
  const mean = timesMs.reduce((a, b) => a + b, 0) / timesMs.length;
  const p95 = timesMs[Math.ceil(timesMs.length * 0.95) - 1];
  console.log(
    JSON.stringify({
      benchmark: label,
      households: households.length,
      totalActivities: households.reduce((s, h) => s + h.activities.length, 0),
      iterations,
      matchingTruncated: plan.matchingTruncated,
      meanMs: Math.round(mean * 100) / 100,
      p95Ms: Math.round(p95 * 100) / 100,
    }),
  );
}

runBench('shanti-5-households', createShantiDemoHouseholds(), 100);
runBench('max-bound-20-households-100-activities', buildMaxBoundedCommunity(), 50);


const dense = (perHousehold: number) => {
  const template = createShantiDemoHouseholds()[0];
  return Array.from({ length: 20 }, (_, index): HouseholdProfile => {
    const id = `dense-${index}`;
    return {
      ...template,
      id,
      communityPrefs: { ...template.communityPrefs, maxAdditionalTimeMinutes: 120, maxAdditionalExposureUgH: 500, carryingCapacityUnits: 15 },
      activities: Array.from({ length: perHousehold }, (_, activity) => ({
        ...template.activities[2], id: `${id}-${activity}`, householdId: id,
        windowStartMinute: 360, windowEndMinute: 1320, startMinute: 540 + activity * 20, durationMinutes: 10,
        travelBufferMinutes: 0, loadUnits: 1, destinationId: 'common-venue', handoffVerified: true,
      })),
    };
  });
};
runBench('dense-20-households-100-matching-errands', dense(5), 20);
runBench('schema-cap-20-households-500-routines', dense(25), 20);
