import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import type { ActivityItem, HourlyForecastPoint } from '../../../shared/schemas/domain';

export const PLAN_METHODOLOGY = 'effective-plan-v1.1';

export function planRevision(value: unknown): string {
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify([PLAN_METHODOLOGY, value]))));
}

export function forecastRevision(hourly: readonly HourlyForecastPoint[], identity = ''): string {
  return planRevision([identity, hourly.map(({ timestamp, dayOffset, hourOfDay, pm25, epochMs }) => [timestamp, dayOffset, hourOfDay, pm25, epochMs])]);
}

export function activityRevisionInput(activity: ActivityItem): unknown {
  const { id, householdId, title, environment, startMinute, durationMinutes, travelBufferMinutes, windowStartMinute,
    windowEndMinute, isFixed, isEssential, isExertionOutdoor, category, transportMode, roundTripKm, destinationId,
    journeyId, errandCompatible, handoffVerified, loadUnits } = activity;
  return [id, householdId, title, environment, startMinute, durationMinutes, travelBufferMinutes, windowStartMinute,
    windowEndMinute, isFixed, isEssential, isExertionOutdoor, category, transportMode, roundTripKm, destinationId,
    journeyId, errandCompatible, handoffVerified, loadUnits];
}
