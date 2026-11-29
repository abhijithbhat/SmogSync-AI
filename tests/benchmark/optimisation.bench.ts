import { performance } from 'node:perf_hooks';
import { DEMO_SCENARIOS, createShantiDemoHouseholds } from '../../src/data/fixtures/shantiDemo';
import { optimiseHouseholdRoutine } from '../../src/domain/scheduling/routineShift';
import { generateCommunityProposals } from '../../src/domain/matching/communitySync';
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
  const warmTraces = households.flatMap((h) => optimiseHouseholdRoutine(h, hourly));
  const warmComm = generateCommunityProposals(households, hourly);
  buildImpactLedger(households, warmTraces, warmComm.proposals);

  const timesMs: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    const traces = households.flatMap((h) => optimiseHouseholdRoutine(h, hourly));
    const comm = generateCommunityProposals(households, hourly);
    buildImpactLedger(households, traces, comm.proposals);
    timesMs.push(performance.now() - t0);
  }
  timesMs.sort((a, b) => a - b);
  const mean = timesMs.reduce((a, b) => a + b, 0) / timesMs.length;
  const p95 = timesMs[Math.floor(timesMs.length * 0.95)];
  console.log(
    JSON.stringify({
      benchmark: label,
      households: households.length,
      totalActivities: households.reduce((s, h) => s + h.activities.length, 0),
      iterations,
      meanMs: Math.round(mean * 100) / 100,
      p95Ms: Math.round(p95 * 100) / 100,
    }),
  );
}

runBench('shanti-5-households', createShantiDemoHouseholds(), 100);
runBench('max-bound-20-households-100-activities', buildMaxBoundedCommunity(), 50);
