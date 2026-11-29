import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_SCENARIOS } from '../../src/data/fixtures/shantiDemo';
import { calculateExposureProxy } from '../../src/domain/exposure/exposureProxy';
import { getEnvironmentalContext } from '../../src/domain/exposure/environment';
import { locationTime, unambiguousLocalEpoch } from '../../shared/forecastTime';
import { OpenMeteoAdapter } from '../../server/adapters/openMeteo';
import { ActivityItemSchema, WorkspaceStateV1Schema, type AirQualitySnapshot } from '../../shared/schemas/domain';
import { createDefaultWorkspaceState, createPersonalHousehold, loadCachedAirQualitySnapshot, saveCachedAirQualitySnapshot, saveWorkspaceState } from '../../src/storage/workspaceStorage';
import { createLatestRequestGate } from '../../src/services/api/latestRequest';

const demo = DEMO_SCENARIOS[0].forecast;
function mockSnapshot(time: number, timezone: string, epochs: number[], values: number[]): AirQualitySnapshot {
  return {
    ...demo, dataState: 'live', retrievedAt: new Date(time).toISOString(),
    location: { ...demo.location, timezone },
    hourly: epochs.map((epochMs, i) => {
      const timestamp = locationTime(epochMs, timezone);
      return { timestamp, epochMs, dayOffset: 0, hourOfDay: Number(timestamp.slice(11, 13)), pm25: values[i], pm10: 50, usAqi: 100 };
    }),
  };
}

test('missing 09:00 remains missing and Delhi current hour uses the selected time zone', () => {
  const now = Date.parse('2026-11-29T04:35:00Z');
  const locations = mockSnapshot(now, 'Asia/Kolkata', [
    Date.parse('2026-11-29T02:30:00Z'), Date.parse('2026-11-29T04:30:00Z'),
  ], [80, 110]);
  const env = getEnvironmentalContext(locations, now);
  assert.equal(env.current?.timestamp, '2026-11-29T10:00');
  assert.equal(env.current?.pm25, 110);
  assert.deepEqual(calculateExposureProxy(540, 30, env.planning).missingHourIndices, [9]);
  assert.equal(getEnvironmentalContext(locations, now + 16 * 60_000).planning.length, 0);
});

test('civil day rollover and DST use real instants for current conditions and withhold ambiguous planning slots', () => {
  const first = Date.parse('2026-11-01T05:00:00Z');
  const second = Date.parse('2026-11-01T06:00:00Z');
  const now = second + 10 * 60_000;
  const snapshot = mockSnapshot(now, 'America/New_York', [first, second], [40, 100]);
  const env = getEnvironmentalContext(snapshot, now);
  assert.equal(env.current?.pm25, 100);
  assert.equal(calculateExposureProxy(60, 30, env.planning).valid, false);
  assert.equal(unambiguousLocalEpoch('2026-11-01T01:00', 'America/New_York'), null);
  assert.equal(unambiguousLocalEpoch('2026-03-08T02:00', 'America/New_York'), null);

  const midnight = Date.parse('2026-11-29T18:30:00Z');
  const rollover = mockSnapshot(midnight, 'Asia/Kolkata', [midnight - 3_600_000, midnight], [90, 60]);
  const next = getEnvironmentalContext(rollover, midnight);
  assert.equal(next.planningDate, '2026-11-30');
  assert.equal(next.planning.length, 1);
  assert.equal(next.current?.pm25, 60);
});

test('Open-Meteo rejects misaligned and duplicate instants and deduplicates a location without reusing the caller label', async () => {
  let calls = 0;
  const start = Date.parse('2026-11-29T02:30:00Z') / 1000;
  let time = [start, start + 7200];
  let pm25 = [100, 70];
  const fetchImpl: typeof fetch = async () => {
    calls++;
    return Response.json({ latitude: 28.61, longitude: 77.21, hourly: { time, pm2_5: pm25, pm10: [80, 100] } });
  };
  const adapter = new OpenMeteoAdapter({ fetchImpl });
  const location = demo.location;
  const [a, b] = await Promise.all([
    adapter.fetchAirQuality(location),
    adapter.fetchAirQuality({ ...location, name: 'Same coordinates, different title' }),
  ]);
  assert.equal(calls, 1);
  assert.notEqual(a.location.name, b.location.name);
  assert.equal(calculateExposureProxy(540, 30, a.hourly).valid, false);
  time = [start, start];
  await assert.rejects(adapter.fetchAirQuality({ ...location, latitude: 28.612 }), { code: 'MALFORMED_RESPONSE' });
  time = [start, start + 3600];
  pm25 = [80];
  await assert.rejects(adapter.fetchAirQuality({ ...location, latitude: 28.613 }), { code: 'MALFORMED_RESPONSE' });
});

test('latest request gate invalidates the old result and a switch to demo defeats late completion', () => {
  const gate = createLatestRequestGate();
  const old = gate.begin();
  const current = gate.begin();
  assert.equal(old.signal.aborted, true);
  assert.equal(gate.isCurrent(old), false);
  assert.equal(gate.isCurrent(current), true);
  gate.cancel();
  assert.equal(gate.isCurrent(current), false);
});

test('personal workspace, orphan IDs, duplicates, 25/26 activity boundary, and empty saved plans', () => {
  const personal = createPersonalHousehold('personal');
  assert.deepEqual(personal.activities, []);
  assert.equal(personal.communityPrefs.voluntaryParticipation, false);
  const sample = createDefaultWorkspaceState();
  assert.equal(WorkspaceStateV1Schema.safeParse(sample).success, true);
  const activities = Array.from({ length: 25 }, (_, i) => ActivityItemSchema.parse({
    ...sample.households[0].activities[0], id: `activity-${i}`, householdId: personal.id,
  }));
  const ws = { ...sample, activeHouseholdId: personal.id, households: [{ ...personal, activities }] };
  assert.equal(WorkspaceStateV1Schema.safeParse(ws).success, true);
  assert.equal(WorkspaceStateV1Schema.safeParse({ ...ws, activeHouseholdId: 'missing' }).success, false);
  for (const list of [[...activities, { ...activities[0], id: '26th' }], [activities[0], activities[0]], [{ ...activities[0], householdId: 'missing' }]]) {
    assert.equal(WorkspaceStateV1Schema.safeParse({ ...ws, households: [{ ...personal, activities: list }] }).success, false);
  }
  assert.equal(WorkspaceStateV1Schema.safeParse({ ...ws, savedPlans: [{
    id: 'invalid', name: 'Empty', createdAt: '', scenarioLabel: '', city: '', households: [],
    routineDecisions: {}, proposalConfirmations: {},
  }] }).success, false);
});

test('browser cache never substitutes a different location and storage failures are detectable', () => {
  const entries = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let fail = false;
  const localStorage = {
    get length() { return entries.size; },
    key: (i: number) => [...entries.keys()][i] ?? null,
    setItem: (key: string, value: string) => { if (fail) throw Error('Quota'); entries.set(key, value); },
    getItem: (key: string) => entries.get(key) ?? null,
    removeItem: (key: string) => { entries.delete(key); },
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } });
  try {
    const snapshot = { ...demo, dataState: 'live' as const, retrievedAt: new Date().toISOString() };
    saveCachedAirQualitySnapshot(snapshot);
    assert.equal(loadCachedAirQualitySnapshot(snapshot.location)?.dataState, 'cached');
    assert.equal(loadCachedAirQualitySnapshot({ ...snapshot.location, latitude: 1 }), null);
    fail = true;
    assert.equal(saveWorkspaceState(createDefaultWorkspaceState()), false);
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('IndoorShield ventilation is conditional on a complete lower-pollution window and equipment', async () => {
  const { selectIndoorRecommendations } = await import('../../src/domain/recommendations/indoorShield');
  const household = DEMO_SCENARIOS[0].households[0];
  const card = (peak: number) => selectIndoorRecommendations(household, 250, { forecastWindows: [
    { startHour: 14, endHour: 16, meanPm25: peak - 5, minPm25: peak - 10, maxPm25: peak, label: '14:00–16:00' },
  ] }).find(({ id }) => id === 'IAQ-004');
  assert.equal(card(100), undefined);
  assert.match(card(50)?.matchReason ?? '', /14:00–16:00/);
  assert.equal(selectIndoorRecommendations(household, null).some(({ id }) => id === 'IAQ-004'), false);
});
