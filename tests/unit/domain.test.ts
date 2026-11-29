import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateExposureProxy,
  classifyUsAqi,
  findLowerPollutionWindows,
} from '../../src/domain/exposure/exposureProxy';
import { optimiseHouseholdRoutine } from '../../src/domain/scheduling/routineShift';
import { evaluateFairAir } from '../../src/domain/fairness/fairAir';
import { generateCommunityProposals } from '../../src/domain/matching/communitySync';
import { selectIndoorRecommendations } from '../../src/domain/recommendations/indoorShield';
import { buildImpactLedger } from '../../src/domain/impact/impactLedger';
import {
  generateImpactCsvReport,
  parseImportedWorkspaceJson,
  sanitizeCsvCell,
} from '../../src/domain/export/reportExport';
import { DEMO_SCENARIOS, createShantiDemoHouseholds } from '../../src/data/fixtures/shantiDemo';
import { migrateWorkspacePayload } from '../../src/storage/workspaceStorage';
import type { ActivityItem, HouseholdProfile, HourlyForecastPoint } from '../../shared/schemas/domain';

function makeFlatHourly(pm25: number | null, hours = 48): HourlyForecastPoint[] {
  return Array.from({ length: hours }, (_, i) => ({
    timestamp: `2026-11-${i < 24 ? '29' : '30'}T${String(i % 24).padStart(2, '0')}:00`,
    hourOfDay: i % 24,
    dayOffset: i < 24 ? 0 : 1,
    pm25,
    pm10: pm25 === null ? null : Math.round(pm25 * 1.4),
    usAqi: pm25 === null ? null : Math.min(500, Math.round(pm25 * 1.5)),
  }));
}

test('exposure proxy integrates partial-hour overlaps accurately', () => {
  const hourly = makeFlatHourly(100);
  hourly[8].pm25 = 200; // 08:00-09:00
  hourly[9].pm25 = 100; // 09:00-10:00

  // 08:30 for 45 minutes -> 30 min (0.5h) at 200 + 15 min (0.25h) at 100 = 100 + 25 = 125 ug*h/m3
  const res = calculateExposureProxy(8 * 60 + 30, 45, hourly);
  assert.equal(res.valid, true);
  assert.equal(res.exposureUgH, 125);
  assert.equal(res.averagePm25, 166.67);
});

test('exposure proxy handles midnight boundary crossings across day 0 and day 1', () => {
  const hourly = makeFlatHourly(80, 48);
  hourly[23].pm25 = 240; // Day 0 23:00-24:00
  hourly[24].pm25 = 120; // Day 1 00:00-01:00

  // 23:30 for 60 min -> 0.5h * 240 + 0.5h * 120 = 180
  const res = calculateExposureProxy(23 * 60 + 30, 60, hourly);
  assert.equal(res.valid, true);
  assert.equal(res.exposureUgH, 180);
});

test('exposure proxy never substitutes zero for missing/null forecast hours', () => {
  const hourly = makeFlatHourly(150);
  hourly[14].pm25 = null;

  const res = calculateExposureProxy(13 * 60 + 30, 60, hourly);
  assert.equal(res.valid, false);
  assert.equal(res.exposureUgH, null);
  assert.deepEqual(res.missingHourIndices, [14]);
});

test('lower pollution windows ignore missing hours and classify US AQI explicitly', () => {
  const scenario = DEMO_SCENARIOS[0];
  const windows = findLowerPollutionWindows(scenario.forecast.hourly, 2, 2);
  assert.equal(windows.length, 2);
  assert.equal(windows[0].startHour, 14); // 14:00-16:00 is lowest in Delhi fixture (112, 118)
  assert.equal(classifyUsAqi(320).label, 'Hazardous (US AQI)');
  assert.equal(classifyUsAqi(null).label, 'Unavailable');
});

test('RoutineShift preserves fixed commitments exactly and shifts flexible outdoor routines away from smog peaks', () => {
  const scenario = DEMO_SCENARIOS[0];
  const hhA = scenario.households[0]; // HH-A101
  const traces = optimiseHouseholdRoutine(hhA, scenario.forecast.hourly);

  const office = traces.find((t) => t.activityId === 'act-a101-office');
  assert.ok(office);
  assert.equal(office.status, 'kept_fixed');
  assert.equal(office.proposedStartMinute, office.baselineStartMinute);

  const walk = traces.find((t) => t.activityId === 'act-a101-walk');
  assert.ok(walk);
  assert.equal(walk.status, 'rescheduled');
  assert.ok((walk.exposureDeltaUgH ?? 0) < 0);
  assert.ok(walk.exertionAdvisory !== null);

  const grocery = traces.find((t) => t.activityId === 'act-a101-grocery');
  assert.ok(grocery);
  assert.equal(grocery.status, 'rescheduled');
  assert.ok((grocery.proposedExposureUgH ?? Infinity) < (grocery.baselineExposureUgH ?? 0));
});

test('RoutineShift respects conflicting fixed schedules and flags missing forecast data honestly', () => {
  const scenario = DEMO_SCENARIOS[0];
  const hhE = scenario.households.find((h) => h.id === 'HH-E502')!;
  const traces = optimiseHouseholdRoutine(hhE, scenario.forecast.hourly);

  const lateNight = traces.find((t) => t.activityId === 'act-e502-latenight');
  assert.ok(lateNight);
  assert.equal(lateNight.status, 'kept_insufficient_data');
  assert.equal(lateNight.baselineExposureUgH, null);
  assert.equal(lateNight.proposedExposureUgH, null);

  // Conflict test: flexible activity whose only lower-PM2.5 slot is blocked by a fixed commitment
  const hourly = makeFlatHourly(250);
  hourly[14].pm25 = 50; // Lowest slot at 14:00
  const customHh: HouseholdProfile = {
    ...hhE,
    activities: [
      {
        id: 'fixed-14',
        householdId: hhE.id,
        title: 'Fixed Meeting',
        category: 'office_commute',
        environment: 'outdoor',
        isFixed: true,
        isEssential: true,
        startMinute: 14 * 60,
        durationMinutes: 60,
        windowStartMinute: 14 * 60,
        windowEndMinute: 15 * 60,
        travelBufferMinutes: 15,
        transportMode: 'petrol_car',
        roundTripKm: 5,
        destinationId: null,
        destinationLabel: 'Office',
        errandCompatible: false,
        loadUnits: 1,
        isExertionOutdoor: false,
      },
      {
        id: 'flex-errand',
        householdId: hhE.id,
        title: 'Flexible Errand',
        category: 'local_errand',
        environment: 'outdoor',
        isFixed: false,
        isEssential: true,
        startMinute: 13 * 60,
        durationMinutes: 30,
        windowStartMinute: 13 * 60,
        windowEndMinute: 15 * 60,
        travelBufferMinutes: 0,
        transportMode: 'petrol_car',
        roundTripKm: 4,
        destinationId: null,
        destinationLabel: 'Bank',
        errandCompatible: false,
        loadUnits: 1,
        isExertionOutdoor: false,
      },
    ],
  };

  const conflictTraces = optimiseHouseholdRoutine(customHh, hourly);
  const flex = conflictTraces.find((t) => t.activityId === 'flex-errand')!;
  // Cannot move into 14:00 because fixed-14 occupies 13:45-15:15 with travel buffer
  assert.equal(flex.proposedStartMinute, 13 * 60);
  assert.equal(flex.status, 'kept_optimal');
});

test('FairAir rejects non-consenting participants, capacity overflow, time burden, exposure burden, and unknown distance', () => {
  const households = createShantiDemoHouseholds();
  const byId = new Map(households.map((h) => [h.id, h]));
  const hourly = DEMO_SCENARIOS[0].forecast.hourly;

  const hhA = byId.get('HH-A101')!;
  const hhB = byId.get('HH-B204')!;
  const hhD = byId.get('HH-D401')!;
  const hhE = byId.get('HH-E502')!;

  // 1. Consent violation (HH-E502 has voluntaryParticipation=false)
  const consentCheck = evaluateFairAir({
    carrierHousehold: hhA,
    carrierActivity: hhA.activities.find((a) => a.id === 'act-a101-grocery')!,
    includedActivities: [
      hhA.activities.find((a) => a.id === 'act-a101-grocery')!,
      hhE.activities.find((a) => a.id === 'act-e502-hardware')!,
    ],
    householdsById: byId,
    scheduledStartMinute: 14 * 60,
    hourly,
  });
  assert.equal(consentCheck.passed, false);
  assert.ok(consentCheck.violations.some((v) => v.code === 'CONSENT_REQUIRED'));

  // 2. Exposure & Time limit violation on HH-D401 (maxAdditionalTime=5, maxAdditionalExposure=0, capacity=2)
  const pharmacyD = hhD.activities.find((a) => a.id === 'act-d401-pharmacy')!;
  const pharmacyB = hhB.activities.find((a) => a.id === 'act-b204-pharmacy')!;
  const tightLimitCheck = evaluateFairAir({
    carrierHousehold: hhD,
    carrierActivity: pharmacyD,
    includedActivities: [pharmacyD, pharmacyB],
    householdsById: byId,
    scheduledStartMinute: 16 * 60 + 15,
    hourly,
  });
  assert.equal(tightLimitCheck.passed, false);
  const codes = tightLimitCheck.violations.map((v) => v.code);
  assert.ok(codes.includes('TIME_LIMIT_EXCEEDED'));
  assert.ok(codes.includes('EXPOSURE_LIMIT_EXCEEDED'));
  assert.ok(codes.includes('CAPACITY_EXCEEDED'));

  // 3. Unknown road distance -> INSUFFICIENT_DATA
  const unknownKmAct: ActivityItem = { ...pharmacyB, roundTripKm: null };
  const unknownDataCheck = evaluateFairAir({
    carrierHousehold: hhA,
    carrierActivity: hhA.activities.find((a) => a.id === 'act-a101-grocery')!,
    includedActivities: [
      hhA.activities.find((a) => a.id === 'act-a101-grocery')!,
      unknownKmAct,
    ],
    householdsById: byId,
    scheduledStartMinute: 14 * 60,
    hourly,
  });
  assert.equal(unknownDataCheck.passed, false);
  assert.ok(unknownDataCheck.violations.some((v) => v.code === 'INSUFFICIENT_DATA'));
});

test('CommunitySync produces expected accepted and rejected proposals on Shanti demo scenario without duplicate assignments', () => {
  const scenario = DEMO_SCENARIOS[0];
  const output = generateCommunityProposals(scenario.households, scenario.forecast.hourly);

  const marketProp = output.proposals.find((p) => p.destinationId === 'dest-sector14-market');
  assert.ok(marketProp);
  assert.equal(marketProp.status, 'accepted_eligible');
  assert.equal(marketProp.includedErrands.length, 3);
  assert.equal(marketProp.tripsAvoided, 2);
  assert.equal(marketProp.kmSaved, 12.8); // 3 * 6.4 - 6.4 = 12.8 km

  // Society Gate Bakery (both walking 0 km) -> rejected due to NO_DISTANCE_SAVING or CONSENT_REQUIRED
  const bakeryProp = output.proposals.find((p) => p.destinationId === 'dest-gate-bakery');
  assert.ok(bakeryProp);
  assert.notEqual(bakeryProp.status, 'accepted_eligible');
  assert.ok(bakeryProp.fairness.violations.some((v) => v.code === 'NO_DISTANCE_SAVING'));

  // Old Market Hardware Lane -> missing roundTripKm -> rejected_insufficient_data
  const hardwareProp = output.proposals.find((p) => p.destinationId === 'dest-hardware-lane');
  assert.ok(hardwareProp);
  assert.equal(hardwareProp.status, 'rejected_insufficient_data');

  // Verify no activityId appears twice across accepted proposals
  const acceptedIds = new Set<string>();
  for (const p of output.proposals.filter((x) => x.status === 'accepted_eligible')) {
    for (const e of p.includedErrands) {
      assert.equal(acceptedIds.has(e.activityId), false);
      acceptedIds.add(e.activityId);
    }
  }
});

test('IndoorShield prioritizes zero-budget source control and existing resources before purchases', () => {
  const hhA = createShantiDemoHouseholds()[0]; // zero_budget, usesIncenseOrDhoop=true, no HEPA
  const recs = selectIndoorRecommendations(hhA, 280);

  assert.ok(recs.length >= 5);
  assert.equal(recs[0].id, 'IAQ-001'); // Pause incense/dhoop is #1 zero-budget source control
  assert.equal(recs[0].budgetCategory, 'zero_budget');
  // Should not suggest HEPA purchase (IAQ-010) for zero_budget household when default filter active
  assert.equal(recs.some((r) => r.id === 'IAQ-010'), false);
});

test('ImpactLedger handles zero baseline denominators, separates potential vs confirmed, and reconciles CO2 unit conversion', () => {
  const scenario = DEMO_SCENARIOS[0];
  const traces = scenario.households.flatMap((hh) =>
    optimiseHouseholdRoutine(hh, scenario.forecast.hourly),
  );
  const comm = generateCommunityProposals(scenario.households, scenario.forecast.hourly, {});
  const ledger = buildImpactLedger(scenario.households, traces, comm.proposals);

  // Unconfirmed by default -> confirmed trips avoided must be 0 while potential is 2
  assert.equal(ledger.potential.tripsAvoided, 2);
  assert.equal(ledger.potential.distanceDifferenceKm, 12.8);
  assert.equal(ledger.confirmed.tripsAvoided, 0);
  assert.equal(ledger.confirmed.distanceDifferenceKm, 0);

  // Illustrative CO2 check: HH-B204 (6.4 km * 158 g/km = 1011.2 g) + HH-C302 (6.4 km * 122 g/km = 780.8 g) = 1.79 kg CO2
  assert.equal(ledger.potential.illustrativeCo2SavedKg, 1.79);

  // Zero-denominator exposure guard (empty forecast)
  const emptyTraces = scenario.households.flatMap((hh) => optimiseHouseholdRoutine(hh, []));
  const zeroLedger = buildImpactLedger(scenario.households, emptyTraces, []);
  assert.equal(zeroLedger.potential.exposurePercentChange, null);
});

test('CSV export neutralizes formula injection and JSON import rejects corrupted payloads safely', () => {
  assert.equal(sanitizeCsvCell('=HYPERLINK("http://evil.example")'), `"'=HYPERLINK(""http://evil.example"")"`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), `'+SUM(A1:A2)`);
  assert.equal(sanitizeCsvCell('-cmd|calc'), `'-cmd|calc`);
  assert.equal(sanitizeCsvCell('@malicious'), `'@malicious`);
  assert.equal(sanitizeCsvCell('Safe Market'), 'Safe Market');

  const scenario = DEMO_SCENARIOS[0];
  const csv = generateImpactCsvReport(
    scenario.forecast,
    [],
    [],
    buildImpactLedger(scenario.households, [], []),
  );
  assert.ok(csv.includes('SmogSync AI'));

  const badSyntax = parseImportedWorkspaceJson('{not valid json');
  assert.equal(badSyntax.ok, false);

  const badSchema = parseImportedWorkspaceJson(JSON.stringify({ schemaVersion: 99, households: [] }));
  assert.equal(badSchema.ok, false);

  // Migration check from legacy v0 object without schemaVersion
  const migrated = migrateWorkspacePayload({
    households: scenario.households,
  });
  assert.ok(migrated);
  assert.equal(migrated.schemaVersion, 1);
});
