import assert from 'node:assert/strict';
import test from 'node:test';
import { buildActivity, defaultActivityDraft, parseClockTime } from '../../src/domain/household/activityDraft';

const draft = { ...defaultActivityDraft, title: '  Pharmacy pickup  ' };

test('activity clocks and overnight windows are validated before committing a draft', () => {
  assert.equal(parseClockTime('00:00'), 0);
  assert.equal(parseClockTime('23:59'), 1439);
  for (const invalid of ['', '24:00', '1:30', '09:60', '10:05:01']) {
    assert.equal(parseClockTime(invalid), null);
  }
  assert.equal(buildActivity({ ...draft, start: '' }, 'a', 'h').ok, false);
  assert.equal(buildActivity({ ...draft, windowStart: '23:00', windowEnd: '09:00' }, 'a', 'h').ok, false);
  assert.equal(buildActivity({ ...draft, windowStart: '23:00', windowEnd: '23:01' }, 'a', 'h').ok, false);
  assert.equal(buildActivity({ ...draft, duration: '5.5' }, 'a', 'h').ok, false);

  const flexible = buildActivity({ ...draft, start: '23:15', windowStart: '23:00', windowEnd: '00:30' }, 'a', 'h');
  assert(flexible.ok);
  assert.equal(flexible.activity.title, 'Pharmacy pickup');
  assert.equal(flexible.activity.windowEndMinute, 1470);
  assert.equal(flexible.activity.roundTripKm, null);

  const fixed = buildActivity({ ...draft, isFixed: true, start: '23:55', windowStart: '', windowEnd: '' }, 'b', 'h');
  assert(fixed.ok);
  assert.equal(fixed.activity.windowStartMinute, 1435);
  assert.equal(fixed.activity.windowEndMinute, 1465);
});

test('indoor activities drop stale outdoor trip details and outdoor hand-offs need an agreed venue', () => {
  const shared = { ...draft, mode: 'petrol_car' as const, distance: '12.34', journeyId: 'one-trip',
    errandCompatible: true, handoffVerified: true, venueId: 'clinic', destinationLabel: 'Clinic' };
  const outdoor = buildActivity(shared, 'a', 'h');
  assert(outdoor.ok);
  assert.equal(outdoor.activity.roundTripKm, 12.34);
  assert.equal(outdoor.activity.handoffVerified, true);
  assert.equal(buildActivity({ ...shared, venueId: '' }, 'a', 'h').ok, false);
  assert.equal(buildActivity({ ...shared, distance: '12 km' }, 'a', 'h').ok, false);

  const indoor = buildActivity({ ...shared, environment: 'indoor', venueId: '', distance: '12 km' }, 'b', 'h');
  assert(indoor.ok);
  assert.equal(indoor.activity.transportMode, 'none');
  assert.equal(indoor.activity.roundTripKm, 0);
  assert.equal(indoor.activity.destinationId, null);
  assert.equal(indoor.activity.journeyId, undefined);
  assert.equal(indoor.activity.errandCompatible, false);
  assert.equal(indoor.activity.handoffVerified, false);
});
