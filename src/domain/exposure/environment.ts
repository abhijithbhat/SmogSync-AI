import type { AirQualitySnapshot, GeoLocation, HourlyForecastPoint } from '../../../shared/schemas/domain';
import { calendarDayDifference, locationTime, unambiguousLocalEpoch, validTimeZone } from '../../../shared/forecastTime';
import { findLowerPollutionWindows } from './exposureProxy';

export const FORECAST_FRESH_MS = 15 * 60_000;

export function unavailableForecast(location: GeoLocation, notice = 'Select or refresh a location to load a modelled forecast.'): AirQualitySnapshot {
  return { location, notice, dataState: 'unavailable', source: 'Unavailable', attribution: '',
    forecastTimestamp: '', retrievedAt: '', isStale: false, hourly: [] };
}

export function getEnvironmentalContext(snapshot: AirQualitySnapshot, now = Date.now()) {
  const demo = snapshot.dataState === 'demo';
  const timezone = snapshot.location.timezone;
  const local = validTimeZone(timezone) ? locationTime(now, timezone) : '';
  const retrieved = Date.parse(snapshot.retrievedAt);
  const age = now - retrieved;
  const stale = !demo && snapshot.dataState !== 'unavailable' &&
    (snapshot.isStale || !Number.isFinite(age) || age < -60_000 || age > FORECAST_FRESH_MS);
  const usable = demo || (snapshot.dataState !== 'unavailable' && Boolean(local) && !stale);
  const planningDate = demo ? snapshot.forecastTimestamp.slice(0, 10) : local.slice(0, 10);
  const minute = demo ? 0 : Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
  const minimumStart = Number.isFinite(minute) ? Math.ceil(minute / 15) * 15 : 1440;
  const planning: HourlyForecastPoint[] = [];
  if (usable) {
    for (const point of snapshot.hourly) {
      const dayOffset = demo ? point.dayOffset : calendarDayDifference(point.timestamp, planningDate);
      if (dayOffset === 0 || dayOffset === 1) planning.push({ ...point, dayOffset });
    }
  }
  let current: HourlyForecastPoint | null = null;
  if (demo) {
    const reference = snapshot.referenceTimestamp ?? snapshot.hourly.find((point) => point.pm25 !== null)?.timestamp;
    current = planning.find((point) => point.timestamp === reference) ?? null;
  } else if (usable) {
    current = planning.find((point) => {
      const epoch = point.epochMs ?? unambiguousLocalEpoch(point.timestamp, timezone);
      return epoch !== null && epoch <= now && now < epoch + 3_600_000;
    }) ?? null;
  }
  const windows = findLowerPollutionWindows(planning, 2, 3, demo ? 0 : Math.ceil(minute / 60));
  return { current, planning, windows, planningDate, minimumStart, stale };
}
