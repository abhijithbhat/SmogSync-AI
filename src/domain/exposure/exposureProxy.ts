import type { HourlyForecastPoint } from '../../../shared/schemas/domain';

export interface ExposureCalculationResult {
  valid: boolean;
  /** Outdoor concentration-time exposure proxy in µg·h/m³, or null when any overlapped hour is missing */
  exposureUgH: number | null;
  /** Weighted average PM2.5 (µg/m³) during the interval, or null if invalid */
  averagePm25: number | null;
  missingHourIndices: number[];
}

export interface LowerPollutionWindow {
  startHour: number;
  endHour: number;
  meanPm25: number;
  minPm25: number;
  maxPm25: number;
  label: string;
}

/**
 * Formats minutes since 00:00 (0..1439, or wrapping past midnight) into HH:MM.
 */
export function formatMinuteOfDay(minute: number): string {
  const normalized = ((Math.round(minute) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Computes the deterministic outdoor concentration-time exposure proxy:
 *   E = sum_h (PM2.5_h * overlap_hours_h)   [units: µg·h/m³]
 *
 * Handles partial-hour overlaps and intervals crossing midnight (using dayOffset 1 hours 24..47).
 * Never substitutes 0 for missing or null forecast hours: returns valid=false and exposureUgH=null.
 */
export function calculateExposureProxy(
  startMinute: number,
  durationMinutes: number,
  hourly: readonly HourlyForecastPoint[],
): ExposureCalculationResult {
  if (durationMinutes <= 0) {
    return { valid: true, exposureUgH: 0, averagePm25: 0, missingHourIndices: [] };
  }

  const endMinute = startMinute + durationMinutes;
  const firstHourIdx = Math.floor(startMinute / 60);
  const lastHourIdx = Math.floor((endMinute - 1) / 60);

  let totalExposure = 0;
  let totalHours = 0;
  const missingHourIndices: number[] = [];

  for (let hourIdx = firstHourIdx; hourIdx <= lastHourIdx; hourIdx++) {
    const hourStart = hourIdx * 60;
    const hourEnd = (hourIdx + 1) * 60;
    const overlapMinutes = Math.min(endMinute, hourEnd) - Math.max(startMinute, hourStart);
    if (overlapMinutes <= 0) continue;

    const point = hourly[hourIdx];
    if (!point || point.pm25 === null || !Number.isFinite(point.pm25)) {
      missingHourIndices.push(hourIdx);
      continue;
    }

    const overlapHours = overlapMinutes / 60;
    totalExposure += point.pm25 * overlapHours;
    totalHours += overlapHours;
  }

  if (missingHourIndices.length > 0 || totalHours <= 0) {
    return {
      valid: false,
      exposureUgH: null,
      averagePm25: null,
      missingHourIndices,
    };
  }

  const roundedExposure = round2(totalExposure);
  const averagePm25 = round2(totalExposure / totalHours);
  return {
    valid: true,
    exposureUgH: roundedExposure,
    averagePm25,
    missingHourIndices: [],
  };
}

/**
 * Identifies relatively lower-pollution 2-hour windows within the primary 24-hour planning horizon.
 * Never labels windows as "safe" — only relatively lower modelled PM2.5 compared to peak hours.
 */
export function findLowerPollutionWindows(
  hourly: readonly HourlyForecastPoint[],
  windowHours = 2,
  maxWindows = 3,
): LowerPollutionWindow[] {
  const dayHorizon = hourly.slice(0, 24);
  if (dayHorizon.length < windowHours) return [];

  const candidates: LowerPollutionWindow[] = [];
  for (let start = 0; start <= dayHorizon.length - windowHours; start++) {
    const slice = dayHorizon.slice(start, start + windowHours);
    if (slice.some((p) => p.pm25 === null || !Number.isFinite(p.pm25))) {
      continue;
    }
    const values = slice.map((p) => p.pm25 as number);
    const meanPm25 = round2(values.reduce((a, b) => a + b, 0) / values.length);
    const minPm25 = round2(Math.min(...values));
    const maxPm25 = round2(Math.max(...values));
    const endHour = (start + windowHours) % 24;
    candidates.push({
      startHour: start,
      endHour,
      meanPm25,
      minPm25,
      maxPm25,
      label: `${String(start).padStart(2, '0')}:00–${String(endHour).padStart(2, '0')}:00`,
    });
  }

  // Deterministic sort: lowest mean PM2.5, then earliest startHour
  candidates.sort((a, b) => a.meanPm25 - b.meanPm25 || a.startHour - b.startHour);

  // Pick non-overlapping windows
  const selected: LowerPollutionWindow[] = [];
  for (const cand of candidates) {
    if (selected.length >= maxWindows) break;
    const overlaps = selected.some(
      (s) => Math.abs(s.startHour - cand.startHour) < windowHours,
    );
    if (!overlaps) {
      selected.push(cand);
    }
  }
  return selected;
}

/**
 * Classifies US AQI strictly using EPA US AQI breakpoints (never relabelled as CPCB AQI).
 */
export function classifyUsAqi(usAqi: number | null): {
  label: string;
  severity: 'unknown' | 'good' | 'moderate' | 'sensitive' | 'unhealthy' | 'very_unhealthy' | 'hazardous';
} {
  if (usAqi === null || !Number.isFinite(usAqi)) {
    return { label: 'Unavailable', severity: 'unknown' };
  }
  if (usAqi <= 50) return { label: 'Good (US AQI)', severity: 'good' };
  if (usAqi <= 100) return { label: 'Moderate (US AQI)', severity: 'moderate' };
  if (usAqi <= 150) return { label: 'Unhealthy for Sensitive Groups (US AQI)', severity: 'sensitive' };
  if (usAqi <= 200) return { label: 'Unhealthy (US AQI)', severity: 'unhealthy' };
  if (usAqi <= 300) return { label: 'Very Unhealthy (US AQI)', severity: 'very_unhealthy' };
  return { label: 'Hazardous (US AQI)', severity: 'hazardous' };
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
